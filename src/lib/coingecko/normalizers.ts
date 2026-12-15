import { CATALOG_BY_MINT, getDexSpec } from '@/lib/solana/catalog';
import type {
  CoinMarketSparkline,
  DerivativeTickerRecord,
  OhlcvCandle,
  PoolRecord,
} from './types';

interface JsonApiResource {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: { id?: string; type?: string } | null }>;
}

interface JsonApiEnvelope {
  data?: JsonApiResource | JsonApiResource[];
  included?: JsonApiResource[];
}

function toNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function stripNetworkPrefix(id: string | undefined): string {
  if (!id) return '';
  const idx = id.indexOf('_');
  return idx >= 0 ? id.slice(idx + 1) : id;
}

function parsePairSymbols(name: string): [string, string] {
  const parts = name.split('/').map((s) => s.trim());
  if (parts.length >= 2) {
    return [parts[0] || 'BASE', parts[1] || 'QUOTE'];
  }
  return [name || 'TOKEN', 'SOL'];
}

export function normalizePoolsResponse(payload: unknown): PoolRecord[] {
  const doc = payload as JsonApiEnvelope | null;
  if (!doc || !doc.data) return [];
  const items = Array.isArray(doc.data) ? doc.data : [doc.data];
  const includedMap = new Map<string, JsonApiResource>();
  for (const inc of doc.included ?? []) {
    includedMap.set(`${inc.type}:${inc.id}`, inc);
  }

  return items
    .map((item): PoolRecord | null => {
      const attrs = item.attributes ?? {};
      const address = String(attrs.address ?? stripNetworkPrefix(item.id));
      if (!address) return null;

      const rels = item.relationships ?? {};
      const baseRef = rels.base_token?.data;
      const quoteRef = rels.quote_token?.data;
      const dexRef = rels.dex?.data;

      const baseInc = baseRef?.id ? includedMap.get(`token:${baseRef.id}`) : undefined;
      const quoteInc = quoteRef?.id ? includedMap.get(`token:${quoteRef.id}`) : undefined;
      const dexInc = dexRef?.id ? includedMap.get(`dex:${dexRef.id}`) : undefined;

      const name = String(attrs.name ?? attrs.pool_name ?? 'UNKNOWN / SOL');
      const [fallbackBase, fallbackQuote] = parsePairSymbols(name);

      const baseTokenAddress = String(
        baseInc?.attributes?.address ?? stripNetworkPrefix(baseRef?.id)
      );
      const quoteTokenAddress = String(
        quoteInc?.attributes?.address ?? stripNetworkPrefix(quoteRef?.id)
      );

      const baseSymbol = String(
        baseInc?.attributes?.symbol ??
          CATALOG_BY_MINT.get(baseTokenAddress)?.symbol ??
          fallbackBase
      );
      const quoteSymbol = String(
        quoteInc?.attributes?.symbol ??
          CATALOG_BY_MINT.get(quoteTokenAddress)?.symbol ??
          fallbackQuote
      );

      const dexId = String(dexRef?.id ?? 'unknown');
      const dexSpec = getDexSpec(dexId);

      const rawFee = toNullableNumber(attrs.pool_fee_percentage);
      const poolFeePct = rawFee !== null && rawFee > 0 ? rawFee : dexSpec.defaultFeePct;
      const feeSource: 'onchain' | 'protocol_default' =
        rawFee !== null && rawFee > 0 ? 'onchain' : 'protocol_default';

      const vol = (attrs.volume_usd as Record<string, unknown> | undefined) ?? {};
      const chg = (attrs.price_change_percentage as Record<string, unknown> | undefined) ?? {};
      const txns = (attrs.transactions as Record<string, Record<string, unknown>> | undefined) ?? {};
      const tx24 = txns.h24 ?? txns.h6 ?? txns.h1 ?? {};

      return {
        id: item.id,
        address,
        name,
        baseSymbol,
        quoteSymbol,
        baseName: String(baseInc?.attributes?.name ?? baseSymbol),
        quoteName: String(quoteInc?.attributes?.name ?? quoteSymbol),
        baseTokenAddress,
        quoteTokenAddress,
        baseImageUrl:
          typeof baseInc?.attributes?.image_url === 'string' &&
          baseInc.attributes.image_url !== 'missing.png'
            ? baseInc.attributes.image_url
            : null,
        coingeckoCoinId:
          typeof baseInc?.attributes?.coingecko_coin_id === 'string'
            ? baseInc.attributes.coingecko_coin_id
            : null,
        dexId,
        dexName: String(dexInc?.attributes?.name ?? dexSpec.label),
        dexModel: dexSpec.model,
        priceUsd: toNumber(attrs.base_token_price_usd),
        quotePriceUsd: toNumber(attrs.quote_token_price_usd),
        priceNative: toNumber(attrs.base_token_price_native_currency),
        reserveUsd: toNumber(attrs.reserve_in_usd),
        fdvUsd: toNullableNumber(attrs.fdv_usd),
        marketCapUsd: toNullableNumber(attrs.market_cap_usd),
        poolFeePct,
        feeSource,
        poolCreatedAt: typeof attrs.pool_created_at === 'string' ? attrs.pool_created_at : null,
        volumeUsd: {
          m5: toNumber(vol.m5),
          h1: toNumber(vol.h1),
          h6: toNumber(vol.h6),
          h24: toNumber(vol.h24),
        },
        priceChangePct: {
          m5: toNumber(chg.m5),
          h1: toNumber(chg.h1),
          h6: toNumber(chg.h6),
          h24: toNumber(chg.h24),
        },
        txns24h: {
          buys: toNumber(tx24.buys),
          sells: toNumber(tx24.sells),
          buyers: toNumber(tx24.buyers),
          sellers: toNumber(tx24.sellers),
        },
      };
    })
    .filter((p): p is PoolRecord => p !== null);
}

export function normalizeOhlcvResponse(payload: unknown): OhlcvCandle[] {
  const doc = payload as {
    data?: { attributes?: { ohlcv_list?: unknown[][] } };
  } | null;
  const rows = doc?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows)) return [];

  const parsed: OhlcvCandle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const time = toNumber(row[0]);
    const open = toNumber(row[1]);
    const high = toNumber(row[2]);
    const low = toNumber(row[3]);
    const close = toNumber(row[4]);
    const volumeUsd = toNumber(row[5]);
    if (time > 0 && close > 0) {
      parsed.push({ time, open, high, low, close, volumeUsd });
    }
  }

  parsed.sort((a, b) => a.time - b.time);
  const deduped: OhlcvCandle[] = [];
  for (const c of parsed) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.time === c.time) deduped[deduped.length - 1] = c;
    else deduped.push(c);
  }
  return deduped;
}

export function normalizeMarketsWithSparkline(payload: unknown): CoinMarketSparkline[] {
  if (!Array.isArray(payload)) return [];
  return payload
    .map((item): CoinMarketSparkline | null => {
      if (!item || typeof item !== 'object') return null;
      const r = item as Record<string, unknown>;
      const price = toNumber(r.current_price);
      if (!r.id || price <= 0) return null;
      const sparkObj = r.sparkline_in_7d as { price?: unknown[] } | undefined;
      const sparkline7d = Array.isArray(sparkObj?.price)
        ? sparkObj.price.map((v) => toNumber(v)).filter((v) => v > 0)
        : [];
      return {
        id: String(r.id),
        symbol: String(r.symbol ?? '').toUpperCase(),
        name: String(r.name ?? ''),
        image: typeof r.image === 'string' ? r.image : null,
        currentPrice: price,
        marketCap: toNullableNumber(r.market_cap),
        totalVolume24h: toNullableNumber(r.total_volume),
        priceChangePct24h: toNullableNumber(r.price_change_percentage_24h),
        sparkline7d,
      };
    })
    .filter((x): x is CoinMarketSparkline => x !== null);
}

export function normalizeDerivativesResponse(payload: unknown): DerivativeTickerRecord[] {
  if (!Array.isArray(payload)) return [];
  return payload
    .map((item): DerivativeTickerRecord | null => {
      if (!item || typeof item !== 'object') return null;
      const r = item as Record<string, unknown>;
      const price = toNumber(r.price);
      if (price <= 0 || !r.symbol) return null;
      return {
        market: String(r.market ?? ''),
        exchangeId: String(r.exchange_id ?? ''),
        symbol: String(r.symbol ?? ''),
        indexId: String(r.index_id ?? '').toUpperCase(),
        coinId: typeof r.coin_id === 'string' ? r.coin_id : null,
        price,
        indexPrice: toNullableNumber(r.index),
        basisPct: toNullableNumber(r.basis),
        spreadPct: toNullableNumber(r.spread),
        fundingRatePct: toNullableNumber(r.funding_rate),
        openInterestUsd: toNumber(r.open_interest),
        volume24hUsd: toNumber(r.volume_24h),
        contractType: String(r.contract_type ?? 'perpetual'),
        lastTradedAt: toNullableNumber(r.last_traded_at),
      };
    })
    .filter((x): x is DerivativeTickerRecord => x !== null);
}
