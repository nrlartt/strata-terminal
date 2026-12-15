# STRATA System Architecture

STRATA is structured as a three-layer quantitative financial terminal for Solana: an authenticated server-side CoinGecko & Solana RPC data gateway, a deterministic TypeScript quantitative engine (`src/lib/quant/`), and an institutional single-viewport React terminal workbench (`src/components/`).

## High-Level Data Flow

```mermaid
flowchart LR
    subgraph Client ["STRATA Workbench (100vw x 100vh)"]
        CB[CommandBar + ⌘K Palette]
        HR[HoldingsRail + Wallet Sync]
        RM[01 Risk Matrix / Monte Carlo / Optimizer]
        CR[02 Correlation Contagion]
        EX[03 Optimal Exit + Cross-DEX Split]
        HG[04 Perp Hedge + RWA Dislocation]
        RD[05 Liquidity Megafilter Radar]
    end

    subgraph Server ["Next.js 15 App Router API Proxy"]
        CG[CoinGecko 3-Tier Gateway\nTTL Cache + SWR + Coalescing]
        RPC[Solana Mainnet JSON-RPC]
        JUP[Jupiter Swap v1 Quote API]
    end

    subgraph External ["Live Onchain & Market Feeds"]
        PRO[CoinGecko Pro / Demo / GeckoTerminal]
        CHAIN[Solana Validator + SPL / Token-2022]
        MEMO[SPL Memo Attestation & Blink Actions]
    end

    HR -->|Holdings & Wallet Pubkey| Server
    Client -->|/api/portfolio/snapshot| CG
    EX -->|/api/pools/token + /api/solana/quote| CG
    EX --> JUP
    HG -->|/api/markets/hedge-rwa| CG
    RD -->|/api/pools/radar| CG
    CG --> PRO
    RPC --> CHAIN
    Client -->|Signed Tx| MEMO
```

## CoinGecko 3-Tier Proxy, Caching & Fault Tolerance (`src/lib/coingecko/client.ts`)

1. **Tier Routing & Auto-Recovery:**
   - Selects `pro-api.coingecko.com/api/v3` (`x-cg-pro-api-key`), `api.coingecko.com/api/v3` (`x-cg-demo-api-key`), or public CoinGecko / `api.geckoterminal.com/api/v2` hosts based on server environment configuration.
   - Automatically detects `10010` / `10011` key-tier mismatches and transparently switches tier without failing the request.
2. **Inflight Request Coalescing & SWR Cache:**
   - Concurrent calls for the same cache key join a single active upstream promise (`inflightRequests`).
   - Fresh cache TTL spans `45s` (megafilter/pool detail) to `600s` (onchain token GT Score & holder telemetry), backed by a `20m` stale-while-revalidate safety window if upstream endpoints throttle or return `429`.
   - Public-tier requests pass through a serialized rate-limiter (`1050ms` minimum spacing) with single-retry backoff.

## Quantitative Engine Modules (`src/lib/quant/`)

| Module | Primary Algorithms |
|---|---|
| `tail-risk.ts` | Cornish-Fisher modified VaR, Historical CVaR, AMM CPMM/CLMM/DLMM exit haircut, Euler component LVaR, 5 stress regimes |
| `var-backtest.ts` | Rolling zero-lookahead Gaussian vs. Cornish-Fisher breach test & Kupiec $LR_{POF}$ ($\chi^2_{1,0.95}$) |
| `monte-carlo.ts` | Seeded Mulberry32 circular block-bootstrap (`1,000` paths × `30D`) & peak-to-trough drawdown odds |
| `optimizer.ts` | Iterative marginal-LVaR coordinate-descent optimizer & BUY/SELL USD rebalance ticket generator |
| `correlation.ts` | Pairwise Pearson log-return matrix, panic contagion blend ($\rho \to 0.95$), underwater drawdown curve |
| `almgren-chriss.ts` | Hyperbolic optimal DEX unwind trajectory, 18-point Pareto frontier, inverse-$\eta$ multi-pool cross-DEX split |
| `hedge-rwa.ts` | OLS perp minimum-variance hedge ($\beta, R^2$), carry/funding venue selector, NYSE/NASDAQ clock & 7-pool RWA spread tracker |

## Solana Integration Points

- **Balance Hydration (`/api/solana/wallet`):** Fetches SOL lamports plus both legacy SPL (`TokenkegQfe...`) and Token-2022 (`TokenzQdBN...`) accounts, mapping balances into live risk positions via CoinGecko spot prices and DEX pool liquidity.
- **Aggregator Execution Cross-Check (`/api/solana/quote`):** Queries Jupiter Swap v1 (`lite-api.jup.ag/swap/v1/quote`) to compare live 1-block full liquidation slippage against Slice #1 of the Almgren-Chriss schedule.
- **Onchain Verification:** Signs a `SHA-256` LVaR digest directly via SPL Memo (`MemoSq4gq...`) and exposes a shareable Solana Actions `v2.2` endpoint (`/api/actions/risk`).
