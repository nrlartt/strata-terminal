# Security Policy

## Server-Side Secret Isolation

- **CoinGecko API Credentials:** `COINGECKO_API_KEY` and `COINGECKO_API_TIER` are read strictly inside Next.js server-side Route Handlers (`src/lib/coingecko/client.ts`). Neither variable carries a `NEXT_PUBLIC_` prefix, and zero API credentials are ever serialized into client bundles, browser storage, or JSON responses.
- **Public-Tier Fallback:** When `COINGECKO_API_KEY` is omitted, the proxy automatically downgrades to rate-limited public CoinGecko and GeckoTerminal endpoints without exposing upstream failure traces.

## Wallet & Signing Scope

- **Read-Only Balance Hydration:** `/api/solana/wallet` queries `getBalance` and `getParsedTokenAccountsByOwner` over read-only JSON-RPC. No private keys, seed phrases, or custodial signers are accepted or stored.
- **Explicit Onchain Attestation:** The `ATTEST ONCHAIN` action builds an explicit single-instruction SPL Memo (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) transaction containing a `SHA-256` risk snapshot digest and delegates signing entirely to the user's connected Solana wallet adapter (Phantom, Solflare, etc.) without touching token approvals or SOL transfers.

## Pool Reserve Sanity & Anti-Spoof Hygiene

- Both `/api/pools/radar` (`ANTI-SPOOF` toggle) and `/api/pools/token/[mint]` enforce reserve-to-volume sanity checks to quarantine outlier low-volume/zero-turnover spoofed reserves from liquidation cost calculations.

## Reporting a Vulnerability

If you discover a security issue in STRATA, please open a private security advisory on the GitHub repository (`nrlartt/strata-terminal`) rather than disclosing active exploit vectors in public issues.
