# STRATA Server API Reference

All routes execute server-side in Next.js App Router (`src/app/api/`) and return JSON envelopes alongside cache/tier telemetry (`meta`).

---

## Endpoints

### `GET /api/health`
Reports server status, active CoinGecko tier (`pro`, `demo`, or `public`), cache entry count, and live Solana mainnet RPC slot health.

### `GET | POST /api/portfolio/snapshot`
Hydrates spot prices, multi-horizon return series, DEX pool TVLs/fees, and onchain token GT Score & holder counts across crypto, stablecoin, and tokenized-equity holdings.
- **Query (`GET`):** `?preset=hybrid-treasury|longtail-alpha|rwa-hedged&lookback=7d|30d|90d`
- **Body (`POST`):** `{ holdings: PortfolioHoldingInput[], lookback?: '7d' | '30d' | '90d' }`

### `GET /api/pools/radar`
Screens Solana DEX liquidity pools via CoinGecko Pro `/onchain/pools/megafilter` (or fallback trending pools on public tier) with server-side anti-spoof anomaly detection and wash-turnover tagging.
- **Query:** `?dex=all|raydium|orca|meteora|pumpswap&minTvl=25000&sort=h24_volume_usd_desc&antiSpoof=1`

### `GET /api/pools/search`
Searches live Solana DEX pools by token symbol, name, or pool address.
- **Query:** `?q=NVDAx`

### `GET /api/pools/token/[mint]`
Fetches competing liquid DEX pools for a given Solana SPL/Token-2022 mint sorted by 24h volume with dust (`< $10K`) and spoofed-TVL quarantine guards for the Cross-DEX Smart Split solver.

### `GET /api/markets/hedge-rwa`
Returns CoinGecko perpetual derivatives tickers (funding rates, open interest, basis, volume) alongside live 7-pool Solana tokenized equity (`NVDAx`, `TSLAx`, `GOOGLx`, `METAx`, `SPYx`, `QQQx`, `AAPLx`) vs. CoinGecko reference dislocation spreads.

### `GET /api/solana/wallet`
Reads live SOL balance and SPL / Token-2022 accounts for a Solana public key (`?address=<pubkey>`) and hydrates holdings for LVaR analysis.

### `GET /api/solana/quote`
Queries Jupiter Swap v1 (`lite-api.jup.ag/swap/v1/quote`) to compare aggregated full-order price impact vs. Almgren-Chriss Slice #1 impact.
- **Query:** `?inputMint=...&amountUsd=...&firstSliceUsd=...&spotPriceUsd=...&decimals=...`

### `GET /api/actions/risk`
Solana Actions `v2.2` Blink endpoint returning DEX pool LVaR haircut, recommended Almgren-Chriss slice sizing, and action links for any Solana pool address (`?address=<pool>&notional=50000`).
