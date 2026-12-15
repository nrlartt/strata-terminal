export type AssetClass = 'crypto' | 'rwa' | 'stable';

export interface CatalogAsset {
  symbol: string;
  name: string;
  coingeckoId: string;
  mintAddress: string;
  poolAddress: string | null;
  decimals: number;
  assetClass: AssetClass;
}

export interface PortfolioHoldingInput {
  id: string;
  symbol: string;
  name: string;
  coingeckoId: string | null;
  mintAddress: string;
  poolAddress: string | null;
  decimals?: number;
  assetClass: AssetClass;
  notionalUsd: number;
}

export interface PortfolioPreset {
  id: string;
  label: string;
  holdings: PortfolioHoldingInput[];
}

export interface DexProtocolSpec {
  id: string;
  label: string;
  model: 'clmm' | 'dlmm' | 'cpmm';
  defaultFeePct: number;
  concentrationFactor: number;
}

export const SOLANA_DEX_SPECS: Record<string, DexProtocolSpec> = {
  orca: {
    id: 'orca',
    label: 'Orca Whirlpools',
    model: 'clmm',
    defaultFeePct: 0.04,
    concentrationFactor: 3.2,
  },
  'raydium-clmm': {
    id: 'raydium-clmm',
    label: 'Raydium CLMM',
    model: 'clmm',
    defaultFeePct: 0.25,
    concentrationFactor: 3.0,
  },
  raydium: {
    id: 'raydium',
    label: 'Raydium AMM',
    model: 'cpmm',
    defaultFeePct: 0.25,
    concentrationFactor: 1.0,
  },
  meteora: {
    id: 'meteora',
    label: 'Meteora DLMM',
    model: 'dlmm',
    defaultFeePct: 0.1,
    concentrationFactor: 3.4,
  },
  'meteora-damm-v2': {
    id: 'meteora-damm-v2',
    label: 'Meteora DAMM v2',
    model: 'clmm',
    defaultFeePct: 0.25,
    concentrationFactor: 2.6,
  },
  pumpswap: {
    id: 'pumpswap',
    label: 'PumpSwap',
    model: 'cpmm',
    defaultFeePct: 0.25,
    concentrationFactor: 1.0,
  },
};

export function getDexSpec(dexId: string): DexProtocolSpec {
  return (
    SOLANA_DEX_SPECS[dexId] ?? {
      id: dexId || 'solana-dex',
      label: dexId
        ? dexId.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : 'Solana DEX',
      model: 'cpmm',
      defaultFeePct: 0.25,
      concentrationFactor: 1.0,
    }
  );
}

export const SOLANA_ASSET_CATALOG: CatalogAsset[] = [
  {
    symbol: 'SOL',
    name: 'Solana',
    coingeckoId: 'solana',
    mintAddress: 'So11111111111111111111111111111111111111112',
    poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2',
    decimals: 9,
    assetClass: 'crypto',
  },
  {
    symbol: 'USDC',
    name: 'USD Coin',
    coingeckoId: 'usd-coin',
    mintAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    poolAddress: null,
    decimals: 6,
    assetClass: 'stable',
  },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    coingeckoId: 'jupiter-exchange-solana',
    mintAddress: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    poolAddress: 'C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg',
    decimals: 6,
    assetClass: 'crypto',
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    coingeckoId: 'bonk',
    mintAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    poolAddress: '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9',
    decimals: 5,
    assetClass: 'crypto',
  },
  {
    symbol: 'WIF',
    name: 'dogwifhat',
    coingeckoId: 'dogwifcoin',
    mintAddress: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    poolAddress: 'EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx',
    decimals: 6,
    assetClass: 'crypto',
  },
  {
    symbol: 'RAY',
    name: 'Raydium',
    coingeckoId: 'raydium',
    mintAddress: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    poolAddress: '6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg',
    decimals: 6,
    assetClass: 'crypto',
  },
  {
    symbol: 'JTO',
    name: 'Jito',
    coingeckoId: 'jito-governance-token',
    mintAddress: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
    poolAddress: 'G2FiE1yn9N9ZJx5e1E2LxxMnHvb1H3hCuHLPfKJ98smA',
    decimals: 9,
    assetClass: 'crypto',
  },
  {
    symbol: 'NVDAx',
    name: 'NVIDIA Tokenized Equity',
    coingeckoId: 'nvidia-coinbase-tokenized-stock',
    mintAddress: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    poolAddress: '49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6',
    decimals: 8,
    assetClass: 'rwa',
  },
  {
    symbol: 'TSLAx',
    name: 'Tesla Tokenized Equity',
    coingeckoId: 'tesla-coinbase-tokenized-stocks',
    mintAddress: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
    poolAddress: '8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF',
    decimals: 8,
    assetClass: 'rwa',
  },
  {
    symbol: 'GOOGLx',
    name: 'Alphabet Tokenized Equity',
    coingeckoId: 'alphabet-coinbase-tokenized-stock',
    mintAddress: 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN',
    poolAddress: 'B8YAwjGYk6qidWzGBXMAxP7nYfG8g74EZ3Y4gFSsobRw',
    decimals: 8,
    assetClass: 'rwa',
  },
  {
    symbol: 'METAx',
    name: 'Meta Tokenized Equity',
    coingeckoId: 'meta-coinbase-tokenized-stock',
    mintAddress: 'Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu',
    poolAddress: '3L7KbPVaAQA4UTecaGQYsm6UCq5F3sZM9zAYkxqYt63j',
    decimals: 8,
    assetClass: 'rwa',
  },
  {
    symbol: 'SPYx',
    name: 'SPDR S&P 500 Tokenized',
    coingeckoId: 'sp500-xstock',
    mintAddress: 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W',
    poolAddress: '6truu3rZuiB9rKQg4VYC3Dt3QwV7DgwGqXrYUcrvnDDE',
    decimals: 8,
    assetClass: 'rwa',
  },
  {
    symbol: 'QQQx',
    name: 'Invesco QQQ Tokenized',
    coingeckoId: 'nasdaq-xstock',
    mintAddress: 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ',
    poolAddress: 'GMjGLWzvK75LPetrgAmdeXnvxc4fUuQPwJxeQqTDU1aG',
    decimals: 8,
    assetClass: 'rwa',
  },
  {
    symbol: 'AAPLx',
    name: 'Apple Tokenized Equity',
    coingeckoId: 'apple-coinbase-tokenized-stock',
    mintAddress: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp',
    poolAddress: 'CKwJZwm7oj3nu4653N1EpDrqXbXAYXoPFiPeEnLouF8y',
    decimals: 8,
    assetClass: 'rwa',
  },
];

export const VERIFIED_SOLANA_RWA_POOLS = [
  '49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6', // NVDAx / USDC
  '8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF', // TSLAx / USDC
  'B8YAwjGYk6qidWzGBXMAxP7nYfG8g74EZ3Y4gFSsobRw', // GOOGLx / USDC
  '3L7KbPVaAQA4UTecaGQYsm6UCq5F3sZM9zAYkxqYt63j', // METAx / USDC
  '6truu3rZuiB9rKQg4VYC3Dt3QwV7DgwGqXrYUcrvnDDE', // SPYx / USDC
  'GMjGLWzvK75LPetrgAmdeXnvxc4fUuQPwJxeQqTDU1aG', // QQQx / USDC
  'CKwJZwm7oj3nu4653N1EpDrqXbXAYXoPFiPeEnLouF8y', // AAPLx / USDC
];

export const CATALOG_BY_MINT = new Map<string, CatalogAsset>(
  SOLANA_ASSET_CATALOG.map((a) => [a.mintAddress, a])
);

export const CATALOG_BY_SYMBOL = new Map<string, CatalogAsset>(
  SOLANA_ASSET_CATALOG.map((a) => [a.symbol.toUpperCase(), a])
);

function holdingFromCatalog(symbol: string, notionalUsd: number): PortfolioHoldingInput {
  const item = CATALOG_BY_SYMBOL.get(symbol.toUpperCase());
  if (!item) {
    throw new Error(`Unknown catalog symbol: ${symbol}`);
  }
  return {
    id: item.symbol.toLowerCase(),
    symbol: item.symbol,
    name: item.name,
    coingeckoId: item.coingeckoId,
    mintAddress: item.mintAddress,
    poolAddress: item.poolAddress,
    decimals: item.decimals,
    assetClass: item.assetClass,
    notionalUsd,
  };
}

export const PORTFOLIO_PRESETS: PortfolioPreset[] = [
  {
    id: 'hybrid-treasury',
    label: 'Hybrid Treasury ($1.0M)',
    holdings: [
      holdingFromCatalog('SOL', 350_000),
      holdingFromCatalog('USDC', 180_000),
      holdingFromCatalog('NVDAx', 150_000),
      holdingFromCatalog('JUP', 120_000),
      holdingFromCatalog('RAY', 100_000),
      holdingFromCatalog('TSLAx', 100_000),
    ],
  },
  {
    id: 'longtail-alpha',
    label: 'Long-Tail Alpha ($250K)',
    holdings: [
      holdingFromCatalog('SOL', 75_000),
      holdingFromCatalog('WIF', 62_500),
      holdingFromCatalog('BONK', 50_000),
      holdingFromCatalog('RAY', 37_500),
      holdingFromCatalog('JTO', 25_000),
    ],
  },
  {
    id: 'rwa-hedged',
    label: 'RWA + Crypto ($500K)',
    holdings: [
      holdingFromCatalog('NVDAx', 140_000),
      holdingFromCatalog('SOL', 125_000),
      holdingFromCatalog('TSLAx', 90_000),
      holdingFromCatalog('USDC', 75_000),
      holdingFromCatalog('GOOGLx', 70_000),
    ],
  },
];
