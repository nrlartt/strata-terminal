import {
  normalizeDerivativesResponse,
  normalizeMarketsWithSparkline,
  normalizeOhlcvResponse,
  normalizePoolsResponse,
} from './normalizers';
import type {
  ApiEnvelope,
  CoinGeckoTier,
  CoinMarketSparkline,
  DataSourceMeta,
  DerivativeTickerRecord,
  OhlcvCandle,
  PoolRecord,
  TokenOnchainInfo,
} from './types';

interface CacheEntry<T> {
  data: T;
  fetchedAt: string;
  expiresAt: number;
  staleUntil: number;
  source: DataSourceMeta['source'];
  tier: CoinGeckoTier;
}

const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const DEMO_BASE = 'https://api.coingecko.com/api/v3';
const GECKO_TERMINAL_BASE = 'https://api.geckoterminal.com/api/v2';

const STALE_WINDOW_MS = 20 * 60 * 1000;
const PUBLIC_MIN_SPACING_MS = 1050;

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<ApiEnvelope<unknown>>>();
let detectedTierOverride: CoinGeckoTier | null = null;
let publicQueueTail: Promise<void> = Promise.resolve();
let lastPublicRequestAt = 0;

function resolveConfiguredTier(): CoinGeckoTier {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) return 'public';
  if (detectedTierOverride) return detectedTierOverride;
  const rawTier = process.env.COINGECKO_API_TIER?.trim().toLowerCase();
  if (rawTier === 'demo') return 'demo';
  return 'pro';
}

export function getActiveCoinGeckoTier(): CoinGeckoTier {
  return resolveConfiguredTier();
}

export function getCacheStats(): { entries: number } {
  return { entries: memoryCache.size };
}

async function waitPublicSlot(): Promise<void> {
  const run = publicQueueTail.then(async () => {
    const now = Date.now();
    const waitMs = Math.max(0, lastPublicRequestAt + PUBLIC_MIN_SPACING_MS - now);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastPublicRequestAt = Date.now();
  });
  publicQueueTail = run.catch(() => undefined);
  return run;
}

function buildTargetRequest(
  path: string,
  tier: CoinGeckoTier
): {
  url: string;
  headers: Record<string, string>;
  source: DataSourceMeta['source'];
  isPublicHost: boolean;
} {
  const apiKey = process.env.COINGECKO_API_KEY?.trim() ?? '';
  const isOnchain = path.startsWith('/onchain/');

  if (tier === 'pro' && apiKey) {
    return {
      url: `${PRO_BASE}${path}`,
      headers: {
        Accept: 'application/json',
        'x-cg-pro-api-key': apiKey,
      },
      source: 'coingecko-pro',
      isPublicHost: false,
    };
  }

  if (tier === 'demo' && apiKey) {
    return {
      url: `${DEMO_BASE}${path}`,
      headers: {
        Accept: 'application/json',
        'x-cg-demo-api-key': apiKey,
      },
      source: 'coingecko-demo',
      isPublicHost: true,
    };
  }

  if (isOnchain) {
    const gtPath = path.replace(/^\/onchain/, '');
    return {
      url: `${GECKO_TERMINAL_BASE}${gtPath}`,
      headers: { Accept: 'application/json' },
      source: 'geckoterminal-public',
      isPublicHost: true,
    };
  }

  return {
    url: `${DEMO_BASE}${path}`,
    headers: { Accept: 'application/json' },
    source: 'coingecko-public',
    isPublicHost: true,
  };
}

async function fetchJsonWithTier(
  path: string,
  tier: CoinGeckoTier,
  retryCount = 0
): Promise<{
  ok: boolean;
  status: number;
  json: unknown;
  source: DataSourceMeta['source'];
  tier: CoinGeckoTier;
  errorText?: string;
}> {
  const target = buildTargetRequest(path, tier);
  if (target.isPublicHost) {
    await waitPublicSlot();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(target.url, {
      headers: target.headers,
      signal: controller.signal,
      cache: 'no-store',
    });

    if (res.status === 429 && retryCount < 1) {
      clearTimeout(timeout);
      await new Promise((resolve) => setTimeout(resolve, 2_200));
      return fetchJsonWithTier(path, tier, retryCount + 1);
    }

    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!res.ok && (res.status === 400 || res.status === 401 || res.status === 403)) {
      const errCode = (json as { status?: { error_code?: number } } | null)?.status?.error_code;
      if (tier === 'pro' && (errCode === 10010 || errCode === 10011)) {
        detectedTierOverride = 'demo';
        return fetchJsonWithTier(path, 'demo');
      }
      if (tier === 'demo' && (errCode === 10010 || errCode === 10011)) {
        detectedTierOverride = 'pro';
        return fetchJsonWithTier(path, 'pro');
      }
      if (tier === 'demo' && path.startsWith('/onchain/')) {
        return fetchJsonWithTier(path, 'public');
      }
    }

    return {
      ok: res.ok,
      status: res.status,
      json,
      source: target.source,
      tier,
      errorText: res.ok ? undefined : `Upstream HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      json: null,
      source: target.source,
      tier,
      errorText: err instanceof Error ? err.message : 'Network error',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function cachedUpstream<T>(
  cacheKey: string,
  ttlMs: number,
  fetcher: (tier: CoinGeckoTier) => Promise<{
    ok: boolean;
    status: number;
    data: T;
    source: DataSourceMeta['source'];
    tier: CoinGeckoTier;
    error?: string;
  }>,
  emptyValue: T
): Promise<ApiEnvelope<T>> {
  const now = Date.now();
  const cached = memoryCache.get(cacheKey) as CacheEntry<T> | undefined;
  if (cached && now < cached.expiresAt) {
    return {
      data: cached.data,
      meta: {
        tier: cached.tier,
        source: cached.source,
        cached: true,
        stale: false,
        fetchedAt: cached.fetchedAt,
      },
    };
  }

  const existingInflight = inflightRequests.get(cacheKey) as
    | Promise<ApiEnvelope<T>>
    | undefined;
  if (existingInflight) {
    return existingInflight;
  }

  const promise = (async (): Promise<ApiEnvelope<T>> => {
    const tier = resolveConfiguredTier();
    const res = await fetcher(tier);
    const fetchedAt = new Date().toISOString();

    if (res.ok) {
      memoryCache.set(cacheKey, {
        data: res.data,
        fetchedAt,
        expiresAt: Date.now() + ttlMs,
        staleUntil: Date.now() + ttlMs + STALE_WINDOW_MS,
        source: res.source,
        tier: res.tier,
      });
      return {
        data: res.data,
        meta: {
          tier: res.tier,
          source: res.source,
          cached: false,
          stale: false,
          fetchedAt,
        },
      };
    }

    const rateLimited = res.status === 429;
    if (cached && Date.now() < cached.staleUntil) {
      return {
        data: cached.data,
        meta: {
          tier: cached.tier,
          source: cached.source,
          cached: true,
          stale: true,
          fetchedAt: cached.fetchedAt,
          rateLimited,
          error: res.error,
        },
      };
    }

    return {
      data: emptyValue,
      meta: {
        tier: res.tier,
        source: res.source,
        cached: false,
        stale: false,
        fetchedAt,
        rateLimited,
        error: res.error ?? 'Unable to fetch market data',
      },
    };
  })();

  inflightRequests.set(cacheKey, promise as Promise<ApiEnvelope<unknown>>);
  try {
    return await promise;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}

export async function getBatchedMarketsWithSparkline(
  ids: string[]
): Promise<ApiEnvelope<CoinMarketSparkline[]>> {
  const unique = Array.from(new Set(ids.filter(Boolean))).sort();
  if (unique.length === 0) {
    return {
      data: [],
      meta: {
        tier: resolveConfiguredTier(),
        source: 'coingecko-public',
        cached: false,
        stale: false,
        fetchedAt: new Date().toISOString(),
      },
    };
  }

  return cachedUpstream<CoinMarketSparkline[]>(
    `coingecko:markets:${unique.join(',')}`,
    90_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        `/coins/markets?vs_currency=usd&ids=${encodeURIComponent(unique.join(','))}&sparkline=true&price_change_percentage=24h`,
        tier
      );
      return {
        ok: res.ok,
        status: res.status,
        data: res.ok ? normalizeMarketsWithSparkline(res.json) : [],
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    []
  );
}

export async function getTokenizedStocksWithSparkline(): Promise<
  ApiEnvelope<CoinMarketSparkline[]>
> {
  return cachedUpstream<CoinMarketSparkline[]>(
    'coingecko:tokenized-stocks-sparkline',
    90_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        '/coins/markets?vs_currency=usd&category=tokenized-stock&order=volume_desc&per_page=100&page=1&sparkline=true',
        tier
      );
      return {
        ok: res.ok,
        status: res.status,
        data: res.ok ? normalizeMarketsWithSparkline(res.json) : [],
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    []
  );
}

export async function getSolanaPoolsMulti(
  addresses: string[]
): Promise<ApiEnvelope<PoolRecord[]>> {
  const unique = Array.from(new Set(addresses.filter(Boolean))).slice(0, 30);
  if (unique.length === 0) {
    return {
      data: [],
      meta: {
        tier: resolveConfiguredTier(),
        source: 'geckoterminal-public',
        cached: false,
        stale: false,
        fetchedAt: new Date().toISOString(),
      },
    };
  }

  return cachedUpstream<PoolRecord[]>(
    `solana:pools-multi:${unique.sort().join(',')}`,
    60_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        `/onchain/networks/solana/pools/multi/${unique.join(',')}?include=base_token,quote_token,dex`,
        tier
      );
      const list = res.ok ? normalizePoolsResponse(res.json) : [];
      if (res.ok) {
        const nowIso = new Date().toISOString();
        for (const p of list) {
          memoryCache.set(`solana:pool:${p.address}`, {
            data: p,
            fetchedAt: nowIso,
            expiresAt: Date.now() + 60_000,
            staleUntil: Date.now() + 60_000 + STALE_WINDOW_MS,
            source: res.source,
            tier: res.tier,
          });
        }
      }
      return {
        ok: res.ok,
        status: res.status,
        data: list,
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    []
  );
}

export async function searchSolanaPools(query: string): Promise<ApiEnvelope<PoolRecord[]>> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      data: [],
      meta: {
        tier: resolveConfiguredTier(),
        source: 'geckoterminal-public',
        cached: false,
        stale: false,
        fetchedAt: new Date().toISOString(),
      },
    };
  }

  return cachedUpstream<PoolRecord[]>(
    `solana:search:${trimmed.toLowerCase()}`,
    60_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        `/onchain/search/pools?query=${encodeURIComponent(trimmed)}&network=solana&include=base_token,quote_token,dex`,
        tier
      );
      return {
        ok: res.ok,
        status: res.status,
        data: res.ok ? normalizePoolsResponse(res.json) : [],
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    []
  );
}

export async function getPoolDetail(address: string): Promise<ApiEnvelope<PoolRecord | null>> {
  return cachedUpstream<PoolRecord | null>(
    `solana:pool:${address}`,
    45_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        `/onchain/networks/solana/pools/${address}?include=base_token,quote_token,dex`,
        tier
      );
      const normalized = res.ok ? normalizePoolsResponse(res.json)[0] ?? null : null;
      return {
        ok: res.ok && normalized !== null,
        status: res.status,
        data: normalized,
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    null
  );
}

export async function getTokenPools(tokenAddress: string): Promise<ApiEnvelope<PoolRecord[]>> {
  return cachedUpstream<PoolRecord[]>(
    `solana:token-pools:${tokenAddress}`,
    60_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        `/onchain/networks/solana/tokens/${tokenAddress}/pools?include=base_token,quote_token,dex&sort=h24_volume_usd_desc&page=1`,
        tier
      );
      return {
        ok: res.ok,
        status: res.status,
        data: res.ok ? normalizePoolsResponse(res.json) : [],
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    []
  );
}

export async function getPoolOhlcv(
  address: string,
  timeframe: 'day' | 'hour' | 'minute' = 'hour',
  aggregate = 1,
  limit = 168
): Promise<ApiEnvelope<OhlcvCandle[]>> {
  return cachedUpstream<OhlcvCandle[]>(
    `solana:ohlcv:${address}:${timeframe}:${aggregate}:${limit}`,
    120_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        `/onchain/networks/solana/pools/${address}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&currency=usd`,
        tier
      );
      return {
        ok: res.ok,
        status: res.status,
        data: res.ok ? normalizeOhlcvResponse(res.json) : [],
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    []
  );
}

export async function getCoinMarketChart(
  coinId: string,
  days: 30 | 90
): Promise<ApiEnvelope<number[]>> {
  return cachedUpstream<number[]>(
    `coingecko:chart:${coinId}:${days}d`,
    300_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        `/coins/${encodeURIComponent(coinId)}/market_chart?vs_currency=usd&days=${days}&interval=daily`,
        tier
      );
      let prices: number[] = [];
      if (res.ok && res.json && typeof res.json === 'object') {
        const raw = (res.json as { prices?: unknown[] }).prices;
        if (Array.isArray(raw)) {
          prices = raw
            .map((pt) => (Array.isArray(pt) ? Number(pt[1]) : 0))
            .filter((v) => Number.isFinite(v) && v > 0);
        }
      }
      return {
        ok: res.ok && prices.length > 0,
        status: res.status,
        data: prices,
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    []
  );
}

export async function getSolanaMegafilterPools(params?: {
  minTvl?: number;
  dex?: string;
  sort?: string;
  page?: number;
}): Promise<ApiEnvelope<PoolRecord[]>> {
  const minTvl = Math.max(0, params?.minTvl ?? 25_000);
  const dex = (params?.dex ?? 'all').toLowerCase();
  const sort = params?.sort ?? 'h24_volume_usd_desc';
  const page = Math.max(1, Math.min(5, params?.page ?? 1));

  return cachedUpstream<PoolRecord[]>(
    `solana:megafilter:${dex}:${minTvl}:${sort}:p${page}`,
    45_000,
    async (tier) => {
      if (tier === 'pro') {
        const dexParam = dex !== 'all' ? `&dexes=${encodeURIComponent(dex)}` : '';
        const res = await fetchJsonWithTier(
          `/onchain/pools/megafilter?networks=solana&include=base_token,quote_token,dex&reserve_in_usd_min=${minTvl}${dexParam}&sort=${encodeURIComponent(sort)}&page=${page}`,
          tier
        );
        if (res.ok) {
          return {
            ok: true,
            status: res.status,
            data: normalizePoolsResponse(res.json).filter((p) => p.reserveUsd >= minTvl),
            source: res.source,
            tier: res.tier,
          };
        }
      }

      const fallback = await fetchJsonWithTier(
        `/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&page=${page}`,
        tier
      );
      const list = fallback.ok
        ? normalizePoolsResponse(fallback.json).filter(
            (p) =>
              p.reserveUsd >= minTvl &&
              (dex === 'all' || p.dexId.toLowerCase().includes(dex))
          )
        : [];
      return {
        ok: fallback.ok,
        status: fallback.status,
        data: list,
        source: fallback.source,
        tier: fallback.tier,
        error: fallback.errorText,
      };
    },
    []
  );
}

export async function getDerivatives(): Promise<ApiEnvelope<DerivativeTickerRecord[]>> {
  return cachedUpstream<DerivativeTickerRecord[]>(
    'coingecko:derivatives',
    90_000,
    async (tier) => {
      const res = await fetchJsonWithTier('/derivatives?include_tickers=unexpired', tier);
      return {
        ok: res.ok,
        status: res.status,
        data: res.ok ? normalizeDerivativesResponse(res.json) : [],
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    []
  );
}

export async function getSolanaTokenInfo(
  mintAddress: string
): Promise<ApiEnvelope<TokenOnchainInfo | null>> {
  const mint = mintAddress.trim();
  if (!mint) {
    return {
      data: null,
      meta: {
        tier: resolveConfiguredTier(),
        source: 'geckoterminal-public',
        cached: false,
        stale: false,
        fetchedAt: new Date().toISOString(),
      },
    };
  }

  return cachedUpstream<TokenOnchainInfo | null>(
    `solana:token-info:${mint}`,
    600_000,
    async (tier) => {
      const res = await fetchJsonWithTier(
        `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`,
        tier
      );
      let info: TokenOnchainInfo | null = null;
      if (res.ok && res.json && typeof res.json === 'object') {
        const attrs = (
          res.json as {
            data?: {
              attributes?: {
                gt_score?: unknown;
                holders?: { count?: unknown };
              };
            };
          }
        )?.data?.attributes;
        if (attrs) {
          const rawScore = Number(attrs.gt_score);
          const rawHolders = Number(attrs.holders?.count);
          info = {
            address: mint,
            gtScore: Number.isFinite(rawScore) ? rawScore : null,
            holdersCount: Number.isFinite(rawHolders) && rawHolders >= 0 ? rawHolders : null,
          };
        }
      }
      return {
        ok: res.ok && info !== null,
        status: res.status,
        data: info,
        source: res.source,
        tier: res.tier,
        error: res.errorText,
      };
    },
    null
  );
}
