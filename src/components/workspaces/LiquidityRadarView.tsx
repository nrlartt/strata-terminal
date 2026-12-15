'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import type { PoolRecord } from '@/lib/coingecko/types';
import type { PortfolioHoldingInput } from '@/lib/solana/catalog';
import { formatBps, formatPct, formatUsd, shortenAddress } from '@/lib/format';

interface RadarRow {
  pool: PoolRecord;
  exitHaircutBps: number;
  exitHaircutUsd: number;
  uniqueTraderRatio: number;
  volToTvl: number;
  reserveToFdvPct: number | null;
  washFlag: boolean;
}

interface LiquidityRadarViewProps {
  onAddToPortfolio: (holding: PortfolioHoldingInput, jumpToExit?: boolean) => void;
}

const DEX_FILTERS = [
  { id: 'all', label: 'ALL DEXS' },
  { id: 'raydium', label: 'RAYDIUM' },
  { id: 'orca', label: 'ORCA' },
  { id: 'meteora', label: 'METEORA' },
  { id: 'pumpswap', label: 'PUMPSWAP' },
];

export function LiquidityRadarView({ onAddToPortfolio }: LiquidityRadarViewProps) {
  const [rows, setRows] = useState<RadarRow[]>([]);
  const [dex, setDex] = useState('all');
  const [minTvl, setMinTvl] = useState(50_000);
  const [notional, setNotional] = useState(50_000);
  const [sort, setSort] = useState('h24_volume_usd_desc');
  const [hideSpoof, setHideSpoof] = useState(true);
  const [filteredSpoofCount, setFilteredSpoofCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadRadar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/pools/radar?notional=${notional}&minTvl=${minTvl}&dex=${dex}&sort=${sort}&hideSpoof=${hideSpoof ? '1' : '0'}`
      );
      const json = (await res.json()) as {
        data?: RadarRow[];
        filteredSpoofCount?: number;
      };
      setRows(json.data ?? []);
      setFilteredSpoofCount(json.filteredSpoofCount ?? 0);
    } finally {
      setLoading(false);
    }
  }, [notional, minTvl, dex, sort, hideSpoof]);

  useEffect(() => {
    void loadRadar();
  }, [loadRadar]);

  const toHolding = (p: PoolRecord): PortfolioHoldingInput => ({
    id: `${p.baseSymbol.toLowerCase()}-${p.address.slice(0, 4)}`,
    symbol: p.baseSymbol,
    name: p.baseName,
    coingeckoId: p.coingeckoCoinId,
    mintAddress: p.baseTokenAddress,
    poolAddress: p.address,
    assetClass: 'crypto',
    notionalUsd: notional,
  });

  return (
    <div className="flex h-full flex-col divide-y divide-carbon-700 overflow-hidden bg-carbon-950">
      {/* Compact Megafilter Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-carbon-900 px-3 py-2 font-mono text-[10.5px]">
        <div className="flex items-center gap-1">
          {DEX_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setDex(f.id)}
              className={`border px-2 py-1 tracking-wider transition-colors ${
                dex === f.id
                  ? 'border-cobalt-400 bg-carbon-800 text-cobalt-400'
                  : 'border-carbon-700 bg-carbon-950 text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-slate-400">
            <span>EXIT SIZE</span>
            <select
              value={notional}
              onChange={(e) => setNotional(Number(e.target.value))}
              className="border border-carbon-700 bg-carbon-950 px-2 py-1 text-slate-100"
            >
              <option value={10000}>$10,000</option>
              <option value={50000}>$50,000</option>
              <option value={100000}>$100,000</option>
              <option value={250000}>$250,000</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-slate-400">
            <span>MIN TVL</span>
            <select
              value={minTvl}
              onChange={(e) => setMinTvl(Number(e.target.value))}
              className="border border-carbon-700 bg-carbon-950 px-2 py-1 text-slate-100"
            >
              <option value={10000}>$10K</option>
              <option value={50000}>$50K</option>
              <option value={250000}>$250K</option>
              <option value={1000000}>$1.0M</option>
            </select>
          </label>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="border border-carbon-700 bg-carbon-950 px-2 py-1 text-slate-100"
          >
            <option value="h24_volume_usd_desc">SORT: 24H VOLUME</option>
            <option value="reserve_usd_desc">SORT: POOL TVL</option>
            <option value="h24_tx_count_desc">SORT: TX COUNT</option>
          </select>

          <button
            type="button"
            onClick={() => setHideSpoof((v) => !v)}
            className={`border px-2 py-1 text-[10px] ${
              hideSpoof
                ? 'border-mint-400/50 bg-mint-400/10 text-mint-400'
                : 'border-carbon-700 bg-carbon-950 text-slate-400'
            }`}
            title="Filter pools with spoofed >$1B reserves or anomalous wash volume"
          >
            {hideSpoof
              ? `ANTI-SPOOF${filteredSpoofCount > 0 ? ` (-${filteredSpoofCount})` : ''}`
              : 'SPOOF SHOWN'}
          </button>

          <button
            type="button"
            onClick={() => void loadRadar()}
            className="flex items-center gap-1 border border-carbon-700 bg-carbon-950 px-2 py-1 text-slate-300 hover:border-cobalt-400"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>SCAN</span>
          </button>
        </div>
      </div>

      {/* Screener Table */}
      <div className="flex-1 overflow-auto bg-carbon-900">
        <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
          <thead className="sticky top-0 border-b border-carbon-700 bg-carbon-950 text-[10px] text-slate-500">
            <tr>
              <th className="px-3 py-2">SOLANA POOL / VENUE</th>
              <th className="px-2 py-2 text-right">PRICE</th>
              <th className="px-2 py-2 text-right">24H %</th>
              <th className="px-2 py-2 text-right">POOL TVL</th>
              <th className="px-2 py-2 text-right">24H VOL</th>
              <th className="px-2 py-2 text-right">VOL/TVL</th>
              <th className="px-2 py-2 text-right">UNIQUE %</th>
              <th className="px-2 py-2 text-right">
                EXIT COST (${(notional / 1000).toFixed(0)}K)
              </th>
              <th className="px-3 py-2 text-right">WORKFLOW</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-carbon-700">
            {rows.map((r) => (
              <tr key={r.pool.address} className="hover:bg-carbon-850">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-100">{r.pool.name}</span>
                    <span className="bg-carbon-950 px-1.5 py-0.5 text-[9.5px] text-slate-400">
                      {r.pool.dexName}
                    </span>
                    {r.washFlag && (
                      <span className="bg-gold-400/15 px-1 py-0.5 text-[9px] text-gold-400">
                        WASH FLAG
                      </span>
                    )}
                  </div>
                  <div className="text-[9.5px] text-slate-500">
                    {shortenAddress(r.pool.address, 5)} · FEE {r.pool.poolFeePct.toFixed(2)}%
                  </div>
                </td>
                <td className="px-2 py-2 text-right text-slate-200">
                  {formatUsd(r.pool.priceUsd)}
                </td>
                <td
                  className={`px-2 py-2 text-right ${
                    r.pool.priceChangePct.h24 >= 0 ? 'text-mint-400' : 'text-crimson-400'
                  }`}
                >
                  {formatPct(r.pool.priceChangePct.h24, 1)}
                </td>
                <td className="px-2 py-2 text-right text-slate-100">
                  {formatUsd(r.pool.reserveUsd, true)}
                </td>
                <td className="px-2 py-2 text-right text-slate-300">
                  {formatUsd(r.pool.volumeUsd.h24, true)}
                </td>
                <td className="px-2 py-2 text-right text-cobalt-400">
                  {r.volToTvl.toFixed(2)}x
                </td>
                <td
                  className={`px-2 py-2 text-right ${
                    r.uniqueTraderRatio < 0.3 ? 'text-gold-400' : 'text-slate-300'
                  }`}
                >
                  {(r.uniqueTraderRatio * 100).toFixed(0)}%
                </td>
                <td
                  className={`px-2 py-2 text-right font-semibold ${
                    r.exitHaircutBps > 500
                      ? 'text-crimson-400'
                      : r.exitHaircutBps > 150
                        ? 'text-gold-400'
                        : 'text-mint-400'
                  }`}
                >
                  {formatBps(r.exitHaircutBps, 0)} ({formatUsd(r.exitHaircutUsd)})
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onAddToPortfolio(toHolding(r.pool), false)}
                      className="inline-flex items-center gap-0.5 border border-carbon-700 bg-carbon-950 px-1.5 py-0.5 text-[10px] text-cobalt-400 hover:border-cobalt-400"
                    >
                      <Plus className="h-2.5 w-2.5" />
                      <span>ADD</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddToPortfolio(toHolding(r.pool), true)}
                      className="inline-flex items-center gap-0.5 border border-carbon-700 bg-carbon-950 px-1.5 py-0.5 text-[10px] text-mint-400 hover:border-mint-400"
                    >
                      <span>EXIT</span>
                      <ArrowRight className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-slate-500">
                  {loading ? 'SCANNING COINGECKO MEGAFILTER...' : 'NO SOLANA POOLS MATCH FILTERS'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
