'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Clock, RefreshCw } from 'lucide-react';
import type { DerivativeTickerRecord } from '@/lib/coingecko/types';
import {
  buildPerpHedgeMatrix,
  type RwaDislocationRow,
  type UsEquityMarketStatus,
} from '@/lib/quant/hedge-rwa';
import type { TailRiskSummary } from '@/lib/quant/tail-risk';
import { formatBps, formatPct, formatUsd, shortenAddress } from '@/lib/format';
import { RwaDislocationChart } from '@/components/viz/RwaDislocationChart';

interface HedgeRwaViewProps {
  risk: TailRiskSummary;
  hedgeSeriesByAsset: Record<'SOL' | 'BTC' | 'ETH', number[]>;
}

export function HedgeRwaView({ risk, hedgeSeriesByAsset }: HedgeRwaViewProps) {
  const [derivatives, setDerivatives] = useState<DerivativeTickerRecord[]>([]);
  const [dislocations, setDislocations] = useState<RwaDislocationRow[]>([]);
  const [marketHours, setMarketHours] = useState<UsEquityMarketStatus | null>(null);
  const [coverageRatio, setCoverageRatio] = useState(0.75);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/markets/hedge-rwa?notional=25000');
      const json = (await res.json()) as {
        data?: {
          derivatives?: DerivativeTickerRecord[];
          dislocations?: RwaDislocationRow[];
          marketHours?: UsEquityMarketStatus;
        };
      };
      setDerivatives(json.data?.derivatives ?? []);
      setDislocations(json.data?.dislocations ?? []);
      setMarketHours(json.data?.marketHours ?? null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const hedges = useMemo(
    () =>
      buildPerpHedgeMatrix({
        portfolioReturns: risk.portfolioHourlyReturns,
        portfolioValueUsd: risk.markValueUsd,
        cvarUsd: risk.expectedShortfallUsd,
        hedgeSeriesByAsset,
        derivatives,
        hedgeCoverageRatio: coverageRatio,
      }),
    [risk, hedgeSeriesByAsset, derivatives, coverageRatio]
  );

  return (
    <div className="flex h-full flex-col divide-y divide-carbon-700 overflow-hidden bg-carbon-950">
      {/* Top Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 bg-carbon-900 px-3 py-2 font-mono text-[11px]">
        <div className="flex items-center gap-4">
          <span className="font-semibold tracking-wider text-slate-200">
            PERP TAIL-HEDGE OPTIMIZER
          </span>
          <label className="flex items-center gap-2 text-[10px] text-slate-400">
            <span>HEDGE RATIO</span>
            <input
              type="range"
              min={0.25}
              max={1.0}
              step={0.05}
              value={coverageRatio}
              onChange={(e) => setCoverageRatio(Number(e.target.value))}
              className="w-28 accent-mint-400"
            />
            <span className="text-mint-400">{Math.round(coverageRatio * 100)}%</span>
          </label>
        </div>

        <div className="flex items-center gap-3">
          {marketHours && (
            <span
              className={`flex items-center gap-1.5 border border-carbon-700 bg-carbon-950 px-2 py-0.5 text-[10px] ${
                marketHours.status === 'OPEN' ? 'text-mint-400' : 'text-gold-400'
              }`}
            >
              <Clock className="h-3 w-3" />
              <span>{marketHours.label}</span>
              <span className="text-slate-500">({marketHours.nyTimeFormatted})</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadData()}
            className="flex items-center gap-1 border border-carbon-700 bg-carbon-950 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cobalt-400"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>SYNC</span>
          </button>
        </div>
      </div>

      {/* Top Half: Minimum-Variance Perp Hedge Matrix */}
      <div className="min-h-0 flex-1 overflow-auto bg-carbon-900">
        <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
          <thead className="sticky top-0 border-b border-carbon-700 bg-carbon-950 text-[10px] text-slate-500">
            <tr>
              <th className="px-3 py-2">PERP INSTRUMENT</th>
              <th className="px-2 py-2 text-right">PORTFOLIO β</th>
              <th className="px-2 py-2 text-right">R²</th>
              <th className="px-2 py-2 text-right">SHORT HEDGE</th>
              <th className="px-2 py-2">BEST VENUE</th>
              <th className="px-2 py-2 text-right">FUNDING APR</th>
              <th className="px-2 py-2 text-right">CARRY / YR</th>
              <th className="px-3 py-2 text-right">CVaR REDUCTION</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-carbon-700">
            {hedges.map((h) => (
              <tr key={h.instrument} className="hover:bg-carbon-850">
                <td className="px-3 py-2.5 font-semibold text-slate-100">
                  {h.instrument}-PERP SHORT
                </td>
                <td className="px-2 py-2.5 text-right text-cobalt-400">
                  {h.beta.toFixed(3)}
                </td>
                <td className="px-2 py-2.5 text-right text-slate-300">
                  {(h.rSquared * 100).toFixed(1)}%
                </td>
                <td className="px-2 py-2.5 text-right font-semibold text-slate-100">
                  {formatUsd(h.optimalShortNotionalUsd)}
                </td>
                <td className="px-2 py-2.5 font-sans text-slate-300">{h.bestVenue}</td>
                <td
                  className={`px-2 py-2.5 text-right ${
                    h.fundingAprPct >= 0 ? 'text-mint-400' : 'text-crimson-400'
                  }`}
                >
                  {formatPct(h.fundingAprPct, 2)}
                </td>
                <td
                  className={`px-2 py-2.5 text-right ${
                    h.annualCarryCostUsd <= 0 ? 'text-mint-400' : 'text-gold-400'
                  }`}
                >
                  {h.annualCarryCostUsd <= 0
                    ? `+${formatUsd(Math.abs(h.annualCarryCostUsd))}`
                    : `-${formatUsd(h.annualCarryCostUsd)}`}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div className="h-1.5 w-16 bg-carbon-950">
                      <div
                        className="h-full bg-mint-400"
                        style={{ width: `${Math.min(100, h.cvarReductionPct)}%` }}
                      />
                    </div>
                    <span className="font-semibold text-mint-400">
                      -{formatUsd(h.postHedgeCvarUsd)} (-{h.cvarReductionPct.toFixed(1)}%)
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Half: RWA Dislocation Chart + Table */}
      <div className="grid h-[270px] shrink-0 grid-cols-1 divide-y divide-carbon-700 bg-carbon-900 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        <div className="min-h-0 lg:col-span-5">
          <RwaDislocationChart rows={dislocations} />
        </div>

        <div className="flex min-h-0 flex-col lg:col-span-7">
          <div className="flex items-center justify-between border-b border-carbon-700 px-3 py-1.5 font-mono text-[10px] tracking-wider text-slate-400">
            <span className="font-semibold text-slate-200">
              SOLANA TOKENIZED EQUITIES VS. COINGECKO REFERENCE ($25K)
            </span>
            <span>{dislocations.length} POOLS</span>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
              <thead className="sticky top-0 border-b border-carbon-700 bg-carbon-950 text-[10px] text-slate-500">
                <tr>
                  <th className="px-3 py-1.5">RWA POOL</th>
                  <th className="px-2 py-1.5 text-right">DEX PX</th>
                  <th className="px-2 py-1.5 text-right">REF PX</th>
                  <th className="px-2 py-1.5 text-right">SPREAD</th>
                  <th className="px-2 py-1.5 text-right">RT COST</th>
                  <th className="px-2 py-1.5 text-right">TVL</th>
                  <th className="px-3 py-1.5 text-right">SIGNAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-700">
                {dislocations.map((row) => (
                  <tr key={row.poolAddress} className="hover:bg-carbon-850">
                    <td className="px-3 py-1.5">
                      <span className="font-semibold text-slate-100">{row.poolName}</span>{' '}
                      <span className="text-[9.5px] text-slate-500">
                        {shortenAddress(row.poolAddress, 4)}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right text-slate-200">
                      {formatUsd(row.onchainPriceUsd)}
                    </td>
                    <td className="px-2 py-1.5 text-right text-slate-400">
                      {formatUsd(row.referencePriceUsd)}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right font-semibold ${
                        row.dislocationBps >= 0 ? 'text-mint-400' : 'text-crimson-400'
                      }`}
                    >
                      {formatBps(row.dislocationBps, 1, true)}
                    </td>
                    <td className="px-2 py-1.5 text-right text-gold-400">
                      {formatBps(row.roundTripCostBps)}
                    </td>
                    <td className="px-2 py-1.5 text-right text-slate-300">
                      {formatUsd(row.reserveUsd, true)}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <span
                        className={`px-1.5 py-0.5 text-[9.5px] ${
                          row.actionable
                            ? 'bg-mint-400/15 text-mint-400'
                            : 'bg-carbon-800 text-slate-500'
                        }`}
                      >
                        {row.actionable ? 'ARB OPEN' : 'INSIDE COST'}
                      </span>
                    </td>
                  </tr>
                ))}
                {dislocations.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                      {loading ? 'SYNCING RWA POOLS...' : 'NO MATCHED RWA POOLS'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
