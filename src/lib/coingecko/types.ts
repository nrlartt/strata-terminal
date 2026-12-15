export type CoinGeckoTier = 'pro' | 'demo' | 'public';

export interface DataSourceMeta {
  tier: CoinGeckoTier;
  source: 'coingecko-pro' | 'coingecko-demo' | 'geckoterminal-public' | 'coingecko-public';
  cached: boolean;
  stale: boolean;
  fetchedAt: string;
  rateLimited?: boolean;
  error?: string;
}

export interface ApiEnvelope<T> {
  data: T;
  meta: DataSourceMeta;
}

export interface PoolRecord {
  id: string;
  address: string;
  name: string;
  baseSymbol: string;
  quoteSymbol: string;
  baseName: string;
  quoteName: string;
  baseTokenAddress: string;
  quoteTokenAddress: string;
  baseImageUrl: string | null;
  coingeckoCoinId: string | null;
  dexId: string;
  dexName: string;
  dexModel: 'clmm' | 'dlmm' | 'cpmm';
  priceUsd: number;
  quotePriceUsd: number;
  priceNative: number;
  reserveUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  poolFeePct: number;
  feeSource: 'onchain' | 'protocol_default';
  poolCreatedAt: string | null;
  volumeUsd: {
    m5: number;
    h1: number;
    h6: number;
    h24: number;
  };
  priceChangePct: {
    m5: number;
    h1: number;
    h6: number;
    h24: number;
  };
  txns24h: {
    buys: number;
    sells: number;
    buyers: number;
    sellers: number;
  };
}

export interface OhlcvCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface CoinMarketSparkline {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  currentPrice: number;
  marketCap: number | null;
  totalVolume24h: number | null;
  priceChangePct24h: number | null;
  sparkline7d: number[];
}

export interface DerivativeTickerRecord {
  market: string;
  exchangeId: string;
  symbol: string;
  indexId: string;
  coinId: string | null;
  price: number;
  indexPrice: number | null;
  basisPct: number | null;
  spreadPct: number | null;
  fundingRatePct: number | null;
  openInterestUsd: number;
  volume24hUsd: number;
  contractType: string;
  lastTradedAt: number | null;
}

export interface TokenOnchainInfo {
  address: string;
  gtScore: number | null;
  holdersCount: number | null;
}
