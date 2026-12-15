'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  solveAlmgrenChriss,
  solveMultiPoolOptimalSplit,
  type CandidateDexPool,
} from '@/lib/quant/almgren-chriss';
import type { PoolRecord } from '@/lib/coingecko/types';
import { computeMoments, pricesToLogReturns, type HydratedPosition } from '@/lib/quant/tail-risk';
import { formatBps, formatUsd } from '@/lib/format';
import { TrajectoryChart } from '@/components/viz/TrajectoryChart';
import { ExecutionFrontierChart } from '@/components/viz/ExecutionFrontierChart';

interface OptimalExitViewProps {
  positions: HydratedPosition[];
  selectedAssetId: string | null;
  onSelectAsset: (id: string) => void;
  barHours: number;
}

interface JupiterCheckResult {
  available: boolean;
  fullQuote?: { outUsd: number; impactBps: number; routeLabels: string[] };
  sliceQuote?: { outUsd: number; impactBps: number; routeLabels: string[] } | null;
  routeSavingsBps?: number;
}

export function OptimalExitView({
  positions,
  selectedAssetId,
  onSelectAsset,
  barHours,
}: OptimalExitViewProps) {
  const tradable = useMemo(
    () => positions.filter((p) => p.assetClass !== 'stable' && p.notionalUsd > 0),
    [positions]
  );

  const activePos = useMemo(
    () => tradable.find((p) => p.id === selectedAssetId) ?? tradable[0] ?? null,
    [tradable, selectedAssetId]
  );

  const [horizonHours, setHorizonHours] = useState(6);
  const [slices, setSlices] = useState(12);
  const [urgency, setUrgency] = useState(3.0);
  const [customReserveOverride, setCustomReserveOverride] = useState<string>('');
  const [jupQuote, setJupQuote] = useState<JupiterCheckResult | null>(null);
  const [jupLoading, setJupLoading] = useState(false);
  const [tokenPools, setTokenPools] = useState<PoolRecord[]>([]);

  const realizedVolAnnPct = useMemo(() => {
    if (!activePos || activePos.hourlyPrices.length < 8) return 85;
    const m = computeMoments(pricesToLogReturns(activePos.hourlyPrices));
    const barsPerYear = (24 / Math.max(1, barHours)) * 365;
    return Math.max(15, m.std * Math.sqrt(barsPerYear) * 100);
  }, [activePos, barHours]);

  const effectiveReserveUsd = useMemo(() => {
    const parsed = Number(customReserveOverride);
    if (customReserveOverride.trim() !== '' && Number.isFinite(parsed) && parsed >= 5_000) {
      return parsed;
    }
    return activePos?.reserveUsd ?? 250_000;
  }, [customReserveOverride, activePos]);

  const ac = useMemo(() => {
    return solveAlmgrenChriss({
      totalNotionalUsd: activePos?.notionalUsd ?? 100_000,
      reserveUsd: effectiveReserveUsd,
      dexId: activePos?.dexId ?? 'raydium',
      poolFeePct: activePos?.poolFeePct ?? 0.25,
      realizedVolAnnPct,
      horizonHours,
      slices,
      urgency,
    });
  }, [activePos, effectiveReserveUsd, realizedVolAnnPct, horizonHours, slices, urgency]);

  // Query live Solana Jupiter aggregator route impact for Full Unwind vs Slice #1
  useEffect(() => {
    if (!activePos || !activePos.mintAddress || activePos.spotPriceUsd <= 0) {
      setJupQuote(null);
      return;
    }
    let cancelled = false;
    setJupLoading(true);
    const firstSliceUsd = ac.trajectory[1]?.optimalSliceUsd ?? activePos.notionalUsd / slices;
    const params = new URLSearchParams({
      inputMint: activePos.mintAddress,
      amountUsd: String(activePos.notionalUsd),
      firstSliceUsd: String(firstSliceUsd),
      spotPriceUsd: String(activePos.spotPriceUsd),
      decimals: String(activePos.decimals ?? 6),
    });

    fetch(`/api/solana/quote?${params.toString()}`)
      .then((r) => r.json())
      .then((json: JupiterCheckResult) => {
        if (!cancelled) setJupQuote(json);
      })
      .catch(() => {
        if (!cancelled) setJupQuote(null);
      })
      .finally(() => {
        if (!cancelled) setJupLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activePos?.mintAddress, activePos?.notionalUsd, activePos?.spotPriceUsd, slices, horizonHours, urgency]);

  // Fetch competing Solana DEX pools for active token mint to compute cross-DEX smart split
  useEffect(() => {
    if (!activePos?.mintAddress || activePos.mintAddress.length < 20) {
      setTokenPools([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/pools/token/${encodeURIComponent(activePos.mintAddress)}`)
      .then((r) => r.json())
      .then((json: { data?: PoolRecord[] }) => {
        if (!cancelled && Array.isArray(json.data)) {
          setTokenPools(json.data);
        }
      })
      .catch(() => {
        if (!cancelled) setTokenPools([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activePos?.mintAddress]);

  const multiPoolSplit = useMemo(() => {
    if (!activePos || tokenPools.length < 2) return null;
    const candidates: CandidateDexPool[] = tokenPools.map((p) => ({
      address: p.address,
      dexId: p.dexId,
      dexName: p.dexName,
      pairLabel: `${p.baseSymbol}/${p.quoteSymbol}`,
      reserveUsd: p.reserveUsd,
      poolFeePct: p.poolFeePct,
      volume24hUsd: p.volumeUsd.h24,
    }));
    const split = solveMultiPoolOptimalSplit(activePos.notionalUsd, candidates);
    return split.allocations.length >= 2 ? split : null;
  }, [activePos, tokenPools]);

  const handleExportCsv = () => {
    if (!activePos) return;
    const header = 'slice,hour_offset,sell_usd,pct_of_order,remaining_usd,est_impact_bps';
    const body = ac.trajectory.slice(1).map((r) => {
      const pct = activePos.notionalUsd > 0 ? (r.optimalSliceUsd / activePos.notionalUsd) * 100 : 0;
      return `${r.step},${r.hourOffset},${r.optimalSliceUsd.toFixed(2)},${pct.toFixed(2)},${r.optimalRemainingUsd.toFixed(2)},${r.sliceImpactBps.toFixed(2)}`;
    });
    const blob = new Blob([[header, ...body].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `strata-exit-${activePos.symbol}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!activePos) {
    return (
      <div className="flex h-full items-center justify-center bg-carbon-950 font-mono text-xs text-slate-500">
        SELECT OR ADD A NON-STABLE SOLANA POSITION TO SOLVE OPTIMAL UNWIND
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col divide-y divide-carbon-700 overflow-hidden bg-carbon-950">
      {/* Control Strip */}
      <div className="grid shrink-0 grid-cols-1 divide-y divide-carbon-700 bg-carbon-900 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        <div className="flex flex-wrap items-center gap-3 px-3 py-2 lg:col-span-7">
          <label className="font-mono text-[10px] text-slate-400">
            ASSET
            <select
              value={activePos.id}
              onChange={(e) => {
                setCustomReserveOverride('');
                onSelectAsset(e.target.value);
              }}
              className="ml-2 border border-carbon-700 bg-carbon-950 px-2 py-1 text-[11px] text-slate-100 focus:border-cobalt-400 focus:outline-none"
            >
              {tradable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.symbol} ({formatUsd(p.notionalUsd)})
                </option>
              ))}
            </select>
          </label>

          <label className="font-mono text-[10px] text-slate-400">
            HORIZON
            <select
              value={horizonHours}
              onChange={(e) => setHorizonHours(Number(e.target.value))}
              className="ml-2 border border-carbon-700 bg-carbon-950 px-2 py-1 text-[11px] text-slate-100"
            >
              {[1, 2, 4, 6, 12, 24].map((h) => (
                <option key={h} value={h}>
                  {h}H
                </option>
              ))}
            </select>
          </label>

          <label className="font-mono text-[10px] text-slate-400">
            SLICES
            <select
              value={slices}
              onChange={(e) => setSlices(Number(e.target.value))}
              className="ml-2 border border-carbon-700 bg-carbon-950 px-2 py-1 text-[11px] text-slate-100"
            >
              {[4, 8, 12, 16, 24].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
            <span>URGENCY</span>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={urgency}
              onChange={(e) => setUrgency(Number(e.target.value))}
              className="w-24 accent-cobalt-400"
            />
            <span className="w-16 text-cobalt-400">
              {urgency === 0 ? 'TWAP (0)' : `${urgency.toFixed(1)} (${ac.frontLoadPct.toFixed(0)}%)`}
            </span>
          </div>

          <label className="font-mono text-[10px] text-slate-400">
            TVL ($)
            <input
              type="number"
              min={5000}
              step={50000}
              placeholder={String(Math.round(effectiveReserveUsd))}
              value={customReserveOverride}
              onChange={(e) => setCustomReserveOverride(e.target.value)}
              className="ml-1.5 w-24 border border-carbon-700 bg-carbon-950 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-100"
            />
          </label>
        </div>

        {/* Comparison Readout */}
        <div className="grid grid-cols-4 divide-x divide-carbon-700 font-mono lg:col-span-5">
          <div className="px-2.5 py-1.5">
            <div className="text-[9px] text-slate-500">OPTIMAL COST</div>
            <div className="text-xs font-semibold tabular-nums text-mint-400">
              {formatUsd(ac.optimalExpectedCostUsd)}
            </div>
            <div className="text-[9.5px] text-slate-400">
              {formatBps(ac.optimalCostBps)}
            </div>
          </div>
          <div className="px-2.5 py-1.5">
            <div className="text-[9px] text-slate-500">LINEAR TWAP</div>
            <div className="text-xs font-semibold tabular-nums text-cobalt-400">
              {formatUsd(ac.twapExpectedCostUsd)}
            </div>
            <div className="text-[9.5px] text-slate-400">
              σ {formatUsd(ac.twapCostStdUsd)}
            </div>
          </div>
          <div className="px-2.5 py-1.5">
            <div className="text-[9px] text-slate-500">1-BLOCK DUMP</div>
            <div className="text-xs font-semibold tabular-nums text-crimson-400">
              {formatUsd(ac.instantDumpCostUsd)}
            </div>
            <div className="text-[9.5px] text-slate-400">
              {formatBps(ac.instantDumpCostBps)}
            </div>
          </div>
          <div className="px-2.5 py-1.5">
            <div className="text-[9px] text-slate-500">SAVED VS DUMP</div>
            <div className="text-xs font-semibold tabular-nums text-gold-400">
              +{formatUsd(ac.savingsVsDumpUsd)}
            </div>
            <div className="text-[9.5px] text-slate-400">
              1ST SLICE {ac.frontLoadPct.toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      {/* Live Jupiter Aggregator Cross-Check Ribbon */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 bg-carbon-950 px-3 py-1.5 font-mono text-[10.5px]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-slate-500">JUPITER LIVE ROUTER CHECK:</span>
          {jupLoading ? (
            <span className="text-cobalt-400">QUERYING SOLANA AGGREGATOR...</span>
          ) : jupQuote?.available && jupQuote.fullQuote ? (
            <>
              <span className="text-crimson-400">
                FULL UNWIND IMPACT: {formatBps(jupQuote.fullQuote.impactBps)}
              </span>
              {jupQuote.sliceQuote && (
                <span className="text-mint-400">
                  SLICE #1 IMPACT: {formatBps(jupQuote.sliceQuote.impactBps)}
                </span>
              )}
              <span className="text-slate-400">
                VENUES: {jupQuote.fullQuote.routeLabels.slice(0, 3).join(' + ') || 'Solana DEX'}
              </span>
            </>
          ) : (
            <span className="text-slate-500">DIRECT POOL CURVE MODEL ACTIVE</span>
          )}
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="flex items-center gap-1 border border-carbon-700 bg-carbon-900 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cobalt-400"
        >
          <Download className="h-3 w-3" />
          <span>EXPORT SCHEDULE CSV</span>
        </button>
      </div>

      {/* Cross-DEX Smart Pool Split Ribbon */}
      {multiPoolSplit && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 bg-carbon-900/70 px-3 py-1 font-mono text-[10px]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-500">CROSS-DEX SMART SPLIT:</span>
            <div className="flex h-2 w-36 overflow-hidden border border-carbon-700 bg-carbon-950">
              {multiPoolSplit.allocations.map((a, idx) => {
                const colors = ['bg-mint-400', 'bg-cobalt-400', 'bg-gold-400', 'bg-slate-400'];
                return (
                  <div
                    key={a.address}
                    style={{ width: `${Math.max(4, a.weightPct)}%` }}
                    className={colors[idx % colors.length]}
                    title={`${a.dexName} (${a.pairLabel}): ${a.weightPct.toFixed(1)}%`}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 tabular-nums text-slate-300">
              {multiPoolSplit.allocations.map((a, idx) => {
                const textColors = ['text-mint-400', 'text-cobalt-400', 'text-gold-400', 'text-slate-300'];
                return (
                  <span key={a.address}>
                    <span className={textColors[idx % textColors.length]}>
                      {a.dexName.toUpperCase()}
                    </span>{' '}
                    {a.weightPct.toFixed(0)}% ({a.pairLabel})
                  </span>
                );
              })}
            </div>
          </div>
          <div className="tabular-nums text-mint-400">
            SPLIT SAVES +{formatUsd(multiPoolSplit.savingsUsd)} ({multiPoolSplit.savingsBps.toFixed(1)} bps) vs {multiPoolSplit.singleBestDex}
          </div>
        </div>
      )}

      {/* Main Charts */}
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-carbon-700 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        <div className="bg-carbon-900 lg:col-span-7">
          <TrajectoryChart
            title={`ALMGREN-CHRISS TRAJECTORY · ${activePos.symbol} (${activePos.dexName})`}
            trajectory={ac.trajectory}
            optimalCostUsd={ac.optimalExpectedCostUsd}
            savingsVsDumpUsd={ac.savingsVsDumpUsd}
          />
        </div>

        <div className="bg-carbon-900 lg:col-span-5">
          <ExecutionFrontierChart
            frontier={ac.frontier}
            currentCostUsd={ac.optimalExpectedCostUsd}
            currentStdUsd={ac.optimalCostStdUsd}
            twapCostUsd={ac.twapExpectedCostUsd}
            twapStdUsd={ac.twapCostStdUsd}
            dumpCostUsd={ac.instantDumpCostUsd}
          />
        </div>
      </div>

      {/* Slice Execution Schedule Table */}
      <div className="h-[195px] shrink-0 overflow-auto bg-carbon-900">
        <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
          <thead className="sticky top-0 border-b border-carbon-700 bg-carbon-950 text-[10px] text-slate-500">
            <tr>
              <th className="px-3 py-1.5">SLICE #</th>
              <th className="px-2 py-1.5">T + HOURS</th>
              <th className="px-2 py-1.5 text-right">SELL NOTIONAL</th>
              <th className="px-2 py-1.5 text-right">% OF ORDER</th>
              <th className="px-2 py-1.5 text-right">REMAINING INVENTORY</th>
              <th className="px-3 py-1.5 text-right">EST SLICE IMPACT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-carbon-700">
            {ac.trajectory.slice(1).map((row) => {
              const pct =
                activePos.notionalUsd > 0
                  ? (row.optimalSliceUsd / activePos.notionalUsd) * 100
                  : 0;
              return (
                <tr key={row.step} className="hover:bg-carbon-850">
                  <td className="px-3 py-1 text-slate-400">#{row.step}</td>
                  <td className="px-2 py-1 text-slate-200">+{row.hourOffset.toFixed(2)}h</td>
                  <td className="px-2 py-1 text-right font-semibold text-mint-400">
                    {formatUsd(row.optimalSliceUsd)}
                  </td>
                  <td className="px-2 py-1 text-right text-slate-300">{pct.toFixed(1)}%</td>
                  <td className="px-2 py-1 text-right text-slate-300">
                    {formatUsd(row.optimalRemainingUsd)}
                  </td>
                  <td className="px-3 py-1 text-right text-gold-400">
                    {formatBps(row.sliceImpactBps)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
