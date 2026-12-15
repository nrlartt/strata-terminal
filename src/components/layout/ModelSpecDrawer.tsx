'use client';

import React from 'react';
import { Download, X } from 'lucide-react';
import type { TailRiskSummary } from '@/lib/quant/tail-risk';

interface ModelSpecDrawerProps {
  open: boolean;
  onClose: () => void;
  risk: TailRiskSummary;
  lookback: '7d' | '30d' | '90d';
}

export function ModelSpecDrawer({
  open,
  onClose,
  risk,
  lookback,
}: ModelSpecDrawerProps) {
  if (!open) return null;

  const exportDossier = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      lookback,
      summary: {
        markValueUsd: risk.markValueUsd,
        realizableExitUsd: risk.realizableExitUsd,
        exitHaircutUsd: risk.totalExitHaircutUsd,
        exitHaircutBps: risk.totalExitHaircutBps,
        annualizedVolPct: risk.annualizedVolPct,
        skewness: risk.skewness,
        excessKurtosis: risk.excessKurtosis,
        gaussianVarUsd: risk.gaussianVarUsd,
        cornishFisherVarUsd: risk.cornishFisherVarUsd,
        expectedShortfallUsd: risk.expectedShortfallUsd,
        lvarUsd: risk.lvarUsd,
      },
      assetContributions: risk.assetContributions,
      stressScenarios: risk.stressScenarios,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `strata-risk-dossier-${lookback}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportDossierCsv = () => {
    const header =
      'asset,weight_pct,notional_usd,ann_vol_pct,pool_tvl_usd,exit_bps,mkt_cvar_usd,total_lvar_usd,gt_score,holders';
    const rows = risk.assetContributions.map((c) =>
      [
        c.symbol,
        c.weightPct.toFixed(2),
        c.notionalUsd.toFixed(2),
        c.realizedVolAnnPct.toFixed(2),
        c.reserveUsd !== null ? c.reserveUsd.toFixed(2) : '',
        c.exitHaircutBps.toFixed(2),
        c.componentMarketVarUsd.toFixed(2),
        c.componentLvarUsd.toFixed(2),
        c.gtScore !== null && c.gtScore !== undefined ? c.gtScore.toFixed(1) : '',
        c.holdersCount !== null && c.holdersCount !== undefined ? c.holdersCount : '',
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `strata-risk-report-${lookback}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const specs = [
    {
      title: '1. CORNISH-FISHER MODIFIED VaR',
      formula:
        'z_CF = z + (z² - 1)S/6 + (z³ - 3z)K/24 - (2z³ - 5z)S²/36',
      note: 'Adjusts Gaussian quantile z for empirical skewness (S) and excess kurtosis (K) from CoinGecko return series.',
    },
    {
      title: '2. EXPECTED SHORTFALL (CVaR)',
      formula: 'ES_α = -E[ R_p | R_p ≤ -VaR_α ] × √h',
      note: 'Coherent mean tail loss across worst (1 - α) historical observations scaled to 1D or 7D risk horizon.',
    },
    {
      title: '3. LIQUIDITY-ADJUSTED VaR (LVaR)',
      formula: 'LVaR = max(CF-VaR, ES) + Σ_i Haircut_i(Notional_i, TVL_i, DEX_i)',
      note: 'Combines market tail risk with onchain CPMM/CLMM curve impact + protocol swap fee from live Solana pool reserves.',
    },
    {
      title: '4. CONTAGION CORRELATION MATRIX',
      formula: "ρ'_ij = ρ_ij + θ(0.95 - ρ_ij),   σ_p = √(wᵀ Σ' w)",
      note: 'Blends empirical log-return Pearson correlations toward panic regime ρ = 0.95 to measure diversification loss.',
    },
    {
      title: '5. ALMGREN-CHRISS OPTIMAL UNWIND',
      formula: 'x_k = X · sinh(κ(T - t_k)) / sinh(κT),   κ = √(λσ² / η)',
      note: 'Balances temporary AMM price impact η = 1/(0.5·TVL·C) against inventory price variance λσ².',
    },
    {
      title: '6. PERP MINIMUM-VARIANCE HEDGE',
      formula: 'β = Cov(R_p, R_perp) / Var(R_perp),   CVaR_post = CVaR · √(1 - c(2-c)R²)',
      note: 'Computes OLS beta against SOL/BTC/ETH and routes short hedge to highest-funding-credit CoinGecko derivatives venue.',
    },
    {
      title: '7. BLOCK-BOOTSTRAP MONTE CARLO',
      formula: 'V_t = V_0 · exp(Σ_{k=1..t} r_{π(k)}),   blk = 4,  N = 1,000',
      note: 'Deterministic circular block-bootstrap preserving volatility clustering to project 30-day P01/P05/P50/P95 paths and ≥15% drawdown probability.',
    },
    {
      title: '8. CROSS-DEX MULTI-POOL SPLIT',
      formula: 'w_m* = (1 / η_m) / Σ_j (1 / η_j),   η_m = 1 / (0.5 · TVL_m · C_m)',
      note: 'Distributes exit flow across competing Orca, Raydium, and Meteora pools inversely proportional to AMM curvature η_m.',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-carbon-700 bg-carbon-950 font-mono">
        <div className="flex items-center justify-between border-b border-carbon-700 px-4 py-3">
          <span className="text-xs font-semibold tracking-widest text-slate-100">
            STRATA QUANTITATIVE SPECIFICATION
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportDossierCsv}
              className="flex items-center gap-1 border border-carbon-700 bg-carbon-900 px-2 py-1 text-[10px] text-cobalt-400 hover:border-cobalt-400"
            >
              <Download className="h-3 w-3" />
              <span>EXPORT CSV</span>
            </button>
            <button
              type="button"
              onClick={exportDossier}
              className="flex items-center gap-1 border border-carbon-700 bg-carbon-900 px-2 py-1 text-[10px] text-mint-400 hover:border-mint-400"
            >
              <Download className="h-3 w-3" />
              <span>EXPORT JSON</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="border border-carbon-700 bg-carbon-900 p-1 text-slate-400 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 divide-y divide-carbon-700 overflow-y-auto">
          {specs.map((s) => (
            <div key={s.title} className="p-4">
              <div className="text-[11px] font-semibold text-cobalt-400">{s.title}</div>
              <div className="mt-1.5 border border-carbon-700 bg-carbon-900 px-2.5 py-2 text-[11px] text-slate-100">
                {s.formula}
              </div>
              <div className="mt-1.5 font-sans text-xs text-slate-400">{s.note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
