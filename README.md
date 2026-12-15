# STRATA

[![CI](https://github.com/nrlartt/strata-terminal/actions/workflows/ci.yml/badge.svg)](https://github.com/nrlartt/strata-terminal/actions/workflows/ci.yml)
[![Live Terminal](https://img.shields.io/badge/Terminal-Live%20on%20Railway-00D182?style=flat)](https://web-production-4d31135a.up.railway.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-4C8DFF.svg)](LICENSE)

**STRATA** is an institutional multi-asset Liquidity-Adjusted Tail Risk (Cornish-Fisher VaR, Expected Shortfall, LVaR) and Almgren-Chriss Optimal DEX Execution terminal for Solana portfolios, tokenized real-world equities (RWAs), and perpetual futures.

**Live Production Terminal:** https://web-production-4d31135a.up.railway.app

![STRATA Risk Matrix](docs/screenshots/01-risk-matrix.png)

---

## Core Architecture

1. **`01 RISK MATRIX` — Multi-Horizon Fat-Tail LVaR, Kupiec POF Backtest, Block-Bootstrap Monte Carlo & Min-LVaR Optimizer**
   - Computes **Gaussian Parametric VaR**, **Cornish-Fisher Modified VaR** (empirical skewness & excess kurtosis), **Historical Expected Shortfall (CVaR)**, and **Liquidity-Adjusted VaR (LVaR)** combining market tail risk with live Solana DEX curve exit haircuts across `7D (1H)`, `30D (1D)`, and `90D (1D)` lookbacks.
   - Includes a zero-lookahead rolling out-of-sample **Kupiec POF VaR Backtest** ($LR_{POF}$ against $\chi^2_{1,0.95} = 3.841$), a deterministic **1,000-Path Block-Bootstrap Monte Carlo Fan Chart** (`P01`/`P05`/`P25`/`P50`/`P75`/`P95` and $\ge 15\%$ drawdown probability over 30D), live **CoinGecko GT Score & Onchain Holder** metrics, and a **1-Click Min-LVaR Portfolio Optimizer** generating exact BUY/SELL rebalance tickets.
   - Overlays a 28-bin empirical return histogram against the Normal PDF curve and renders per-holding LVaR decomposition waterfalls alongside five deterministic stress regimes (`SOL -35% Shock`, `DEX TVL -60% Crunch`, `Correlation -> 0.95`, `Off-Hours RWA Gap`).

2. **`02 CORRELATION` — Dynamic Contagion Matrix & Underwater Drawdown**
   - Evaluates the pairwise Pearson log-return correlation matrix across crypto and tokenized-equity holdings, paired with the portfolio's cumulative underwater drawdown curve.
   - Simulates tail contagion ($\rho_{ij} \to 0.95$) to quantify how much diversification benefit vanishes during systemic market selloffs.

3. **`03 OPTIMAL EXIT` — Almgren-Chriss DEX Liquidation Solver, Cross-DEX Smart Split & Jupiter Cross-Check**
   - Calibrates temporary AMM slippage ($\eta$) and permanent arbitrage drift ($\gamma$) directly from live Raydium, Orca, and Meteora pool reserves and fee tiers, with an inverse-curvature **Cross-DEX Multi-Pool Smart Split** distributor ($w_m^* \propto 1/\eta_m$) across up to 4 competing Solana venues.
   - Solves the closed-form discrete Almgren-Chriss hyperbolic inventory trajectory against Linear TWAP and an Instant 1-Block Dump, plotting the 18-point 2D Pareto Execution Frontier and cross-checking live Solana Jupiter Aggregator route impacts for Full Unwind vs. Slice #1 with CSV schedule export.

4. **`04 HEDGE & RWA` — Perp Minimum-Variance Tail Hedge & 7/24 RWA Dislocation**
   - Computes empirical OLS betas ($\beta$) and explained variance ($R^2$) against `SOL`, `BTC`, and `ETH` perpetual futures, routing optimal short hedges to the lowest-carry CoinGecko derivatives venue.
   - Tracks 6+ Solana DEX tokenized equity pools (`NVDAx`, `TSLAx`, `GOOGLx`, `METAx`, `SPYx`, `QQQx`) against CoinGecko reference prices, net of round-trip DEX execution costs and live `America/New_York` equity session hours.

5. **`05 RADAR` — Solana Onchain Liquidity & Anti-Spoof Screener**
   - Powered by CoinGecko Pro `/onchain/pools/megafilter`, screening Solana Raydium, Orca, Meteora, and PumpSwap pools by TVL, volume turnover, unique trader dispersion, anti-spoof reserve anomaly filtering, and exit haircut at custom order sizes, with one-click portfolio injection and Almgren-Chriss exit planning.

---

## Screenshots

| Correlation & Drawdown | Almgren-Chriss & Pareto Frontier |
|---|---|
| ![Correlation Matrix](docs/screenshots/02-correlation.png) | ![Optimal Exit](docs/screenshots/03-optimal-exit.png) |

| Perp Tail Hedge & RWA Radar | Onchain Liquidity Megafilter |
|---|---|
| ![Hedge & RWA](docs/screenshots/04-hedge-rwa.png) | ![Liquidity Radar](docs/screenshots/05-liquidity-radar.png) |

| Block-Bootstrap Monte Carlo | Global `⌘K` Command Palette |
|---|---|
| ![Monte Carlo Fan Chart](docs/screenshots/06-monte-carlo.png) | ![Command Palette](docs/screenshots/07-command-palette.png) |

---

## Documentation

- [System Architecture](docs/ARCHITECTURE.md) — Server-side CoinGecko 3-tier proxy, caching/SWR, quantitative engines, and Solana integration diagram
- [Quantitative Methodology](docs/METHODOLOGY.md) — Formal mathematical specification for all 8 models (`CF-VaR`, `ES`, `LVaR`, `Kupiec POF`, `Min-LVaR`, `Monte Carlo`, `Almgren-Chriss`, `Cross-DEX Split`, `Perp OLS Hedge`)
- [Server API Reference](docs/API.md) — Endpoint reference across all 9 Next.js App Router handlers
- [Security Policy](SECURITY.md) — Secret isolation, read-only wallet scope, SPL Memo signing boundaries, and anti-spoof guards
- [MIT License](LICENSE) — Copyright (c) 2026 `nrlartt`

---

## How CoinGecko API Is Used

All CoinGecko and GeckoTerminal requests execute strictly server-side inside Next.js Route Handlers (`src/lib/coingecko/client.ts`) with TTL caching, stale-while-revalidate protection, request coalescing, and automatic `pro` / `demo` / `public` tier routing.

| Endpoint | Purpose |
|---|---|
| `GET /coins/markets?ids=...&sparkline=true` | Batched spot prices and 168-hour return series for Solana crypto & hedge benchmarks |
| `GET /coins/{id}/market_chart?days=30\|90` | Multi-horizon 30D and 90D daily return calibration |
| `GET /coins/markets?category=tokenized-stock&sparkline=true` | Tokenized equity reference prices and 168-hour history for hybrid RWA portfolios |
| `GET /onchain/networks/solana/pools/multi/{addresses}` | Batched Raydium, Orca, and Meteora pool reserves, fee tiers, and 24h volumes |
| `GET /onchain/pools/megafilter` | High-throughput Solana DEX pool screening for `05 RADAR` |
| `GET /onchain/search/pools`, `/tokens/{address}/pools` & `/tokens/{address}/info` | Live pool discovery, cross-DEX split routing, onchain token GT Score & holder metrics |
| `GET /derivatives?include_tickers=unexpired` | Perpetual funding rates, open interest, and venue selection for tail hedging |

Additional terminal productivity features include a global **`Ctrl+K` / `⌘K` Command Palette**, reproducible **Shareable Snapshot URLs** (`?h=SOL:350000,...&c=99&d=1&lb=30d`), and one-click **JSON / CSV Risk Report Exports**.

Market data provided by [CoinGecko](https://www.coingecko.com/en/api). Onchain DEX data powered by [GeckoTerminal](https://www.geckoterminal.com).

---

## How Solana Is Used

1. **Live Wallet Balance & SPL Hydration (`GET /api/solana/wallet`)**: Queries `getBalance` and `getParsedTokenAccountsByOwner` (`TokenkegQfe...` and `TokenzQdBN...` Token-2022) via `@solana/web3.js` to load real wallet holdings directly into the LVaR risk engine.
2. **Jupiter Swap v1 Route Cross-Check (`GET /api/solana/quote`)**: Benchmarks Almgren-Chriss Slice #1 vs. Full Unwind against live aggregated Solana DEX routes (`lite-api.jup.ag`).
3. **SPL Memo Onchain Risk Attestation**: Signs a `SHA-256` digest of the live LVaR snapshot onto Solana via the SPL Memo program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) directly from the connected Phantom/Solflare wallet.
4. **Solana Actions (Blink) (`GET /api/actions/risk`)**: Implements Solana Actions `v2.2` returning live exit haircut and Almgren-Chriss optimal unwind telemetry for any Solana DEX pool.

---

## Setup & Configuration

```bash
git clone https://github.com/nrlartt/strata-terminal.git
cd strata-terminal
npm install
cp .env.example .env
```

### Environment Variables (`.env.example`)

| Variable | Description | Default |
|---|---|---|
| `COINGECKO_API_KEY` | Optional CoinGecko Analyst/Lite/Pro or Demo API key. Leave blank to run on public rate-limited endpoints. | `""` |
| `COINGECKO_API_TIER` | API routing tier: `pro` (Analyst/Lite/Pro/Enterprise) or `demo`. | `pro` |
| `SOLANA_RPC_URL` | Server-side Solana JSON-RPC endpoint for wallet balance hydration and slot telemetry. | `https://api.mainnet-beta.solana.com` |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Client-side Solana RPC endpoint for Wallet Adapter context. | `https://api.mainnet-beta.solana.com` |

```bash
npm test
npm run typecheck
npm run dev
```
