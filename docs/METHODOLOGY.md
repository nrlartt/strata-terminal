# Quantitative Methodology

Every number displayed in STRATA is deterministically computed in TypeScript (`src/lib/quant/`) from live CoinGecko, GeckoTerminal, and Solana RPC telemetry.

---

## 1. Cornish-Fisher Modified VaR & Expected Shortfall (`tail-risk.ts`)

Given empirical log returns $r_t = \ln(P_t / P_{t-1})$ over the active lookback (`7D` hourly `168` bars, `30D` daily, or `90D` daily), let $\mu$, $\sigma$, skewness $S$, and excess kurtosis $K$ represent the portfolio's sample moments. The Gaussian quantile $z_\alpha$ ($1.6449$ at `95%`, $2.3263$ at `99%`) is adjusted via the Cornish-Fisher expansion:

$$z_{CF} = z_\alpha + \frac{z_\alpha^2 - 1}{6} S + \frac{z_\alpha^3 - 3 z_\alpha}{24} K - \frac{2 z_\alpha^3 - 5 z_\alpha}{36} S^2$$

Portfolio Value-at-Risk scaled over horizon $h$ bars (`1D` or `7D`):

$$\text{CF-VaR}_{\alpha, h} = V_{\text{mark}} \cdot \left( z_{CF} \sigma \sqrt{h} - \mu h \right)$$

Coherent Historical Expected Shortfall (`CVaR`) averages losses beyond the empirical $\alpha$-quantile tail:

$$\text{ES}_{\alpha, h} = -E\left[ R_p \mid R_p \le -\text{VaR}_\alpha \right] \cdot V_{\text{mark}} \sqrt{h}$$

---

## 2. AMM Exit Haircut & Liquidity-Adjusted VaR (`tail-risk.ts`)

Spot mark-to-market valuations ignore DEX pool curvature. For each holding with notional $Q_i$, pool reserve $\text{TVL}_i$, swap fee $f_i$, and concentration multiplier $C_i$ (`1.0` for CPMM, `2.6`–`3.4` for Raydium CLMM / Orca / Meteora DLMM):

$$\text{Depth}_{i} = 0.5 \cdot \text{TVL}_i \cdot C_i, \qquad \text{Haircut}_i = Q_i \cdot \left( f_i + \frac{Q_i}{\text{Depth}_i + Q_i} \right)$$

Total portfolio **Liquidity-Adjusted VaR (`LVaR`)** combines market tail loss with full onchain liquidation cost:

$$\text{LVaR} = \max(\text{CF-VaR}, \text{ES}) + \sum_i \text{Haircut}_i$$

Individual asset risk attribution decomposes market CVaR via Euler covariance allocation ($w_i \beta_i \cdot \text{ES}$) plus each asset's own DEX exit haircut.

---

## 3. Zero-Lookahead Kupiec POF VaR Backtest (`var-backtest.ts`)

To validate tail calibration without lookahead bias, rolling window $t$ estimates $(\mu_t, \sigma_t, S_t, K_t)$ strictly from prior observations $[t - W, t - 1]$ (`W >= 24` when available) and evaluates out-of-sample breaches $x$ on bar $t$. The Kupiec Proportion-of-Failures likelihood ratio statistic tests breach frequency $\hat{p} = x / N$ against expected rate $p = 1 - \alpha$:

$$LR_{POF} = -2 \ln \left( \frac{(1 - p)^{N - x} p^x}{(1 - \hat{p})^{N - x} \hat{p}^x} \right)$$

Models pass at 95% statistical confidence when $LR_{POF} \le \chi^2_{1, 0.95} = 3.841$.

---

## 4. Min-LVaR Coordinate-Descent Optimizer (`optimizer.ts`)

Starting from current portfolio weights while holding total portfolio notional fixed, a 6-pass marginal-LVaR coordinate descent shifts $5\%$–$2\%$ increments iteratively from the highest marginal-LVaR risky asset to the lowest marginal-LVaR candidate (`stable` capped at $\le 40\%$, maximum single asset cap $\le 60\%$), emitting actionable `BUY` / `SELL` / `HOLD` USD tickets alongside projected LVaR and exit-haircut savings.

---

## 5. Seeded Block-Bootstrap Monte Carlo (`monte-carlo.ts`)

To project non-normal 30-day portfolio paths without assuming i.i.d. Gaussian increments, STRATA draws `N = 1,000` simulated paths using a deterministic Mulberry32 PRNG (`seed = 20260417`) and circular contiguous blocks of `blk = 4` historical portfolio returns to preserve volatility clustering. Across each day $d \in [0, 30]$, it extracts empirical quantiles (`P01`, `P05`, `P25`, `P50`, `P75`, `P95`), probability of terminal loss, and probability of experiencing a $\ge 15\%$ peak-to-trough drawdown.

---

## 6. Contagion Correlation Matrix (`correlation.ts`)

Given pairwise empirical Pearson correlations $\rho_{ij}$, stress parameter $\theta \in [0, 1]$ warps off-diagonal correlations toward panic regime correlation $0.95$:

$$\rho'_{ij} = \rho_{ij} + \theta (0.95 - \rho_{ij}), \qquad \sigma_p(\theta) = \sqrt{\mathbf{w}^\top \Sigma'(\theta) \mathbf{w}}$$

Comparing diversified portfolio volatility against weighted standalone volatility quantifies active diversification benefit and contagion erasure.

---

## 7. Almgren-Chriss Optimal DEX Execution & Cross-DEX Smart Split (`almgren-chriss.ts`)

Modeling temporary AMM slippage $\eta = 1 / (0.5 \cdot \text{TVL} \cdot C)$ and permanent drift $\gamma = 0.25 / (0.5 \cdot \text{TVL})$, the discrete hyperbolic unwind trajectory over horizon $T$ (`0.5..72h`) governed by urgency $\kappa = \sqrt{\lambda \sigma^2 / \eta}$ follows:

$$x_k = X \cdot \frac{\sinh(\kappa (T - t_k))}{\sinh(\kappa T)}$$

Across $M \le 4$ competing liquidity pools (`Orca`, `Raydium CLMM`, `Meteora`) for the same token mint, quadratic slippage minimization yields closed-form venue weights inversely proportional to pool curvature $\eta_m$:

$$w_m^* = \frac{1 / \eta_m}{\sum_{j=1}^M (1 / \eta_j)}$$

---

## 8. Minimum-Variance Perp Tail-Hedge & RWA Dislocation (`hedge-rwa.ts`)

For benchmark perpetual futures (`SOL`, `BTC`, `ETH`), OLS regression yields optimal portfolio beta $\beta = \text{Cov}(R_p, R_{\text{perp}}) / \text{Var}(R_{\text{perp}})$ and explained variance $R^2$, projecting post-hedge CVaR reduction via $\text{CVaR}_{\text{post}} = \text{CVaR} \sqrt{1 - c(2 - c)R^2}$ at coverage $c \in [0, 1]$ and selecting the lowest-carry CoinGecko derivatives venue. Tokenized equities are benchmarked against CoinGecko reference prices and live `America/New_York` regular/extended/weekend equity session windows.
