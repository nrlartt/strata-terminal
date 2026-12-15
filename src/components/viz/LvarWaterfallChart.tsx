'use client';

import React from 'react';
import type { AssetRiskContribution } from '@/lib/quant/tail-risk';
import { formatUsd } from '@/lib/format';

export function LvarWaterfallChart({
  contributions,
  compactHeader = false,
}: {
  contributions: AssetRiskContribution[];
  compactHeader?: boolean;
}) {
  const maxTotal = Math.max(
    1,
    ...contributions.map((c) => c.componentLvarUsd)
  );

  return (
    <div className="flex h-full flex-col">
      {!compactHeader && (
        <div className="flex items-center justify-between border-b border-carbon-700 px-3 py-2 text-[11px] font-mono">
          <span className="font-semibold tracking-wider text-slate-200">
            LVaR DECOMPOSITION BY HOLDING
          </span>
          <div className="flex items-center gap-3 text-[10px]">
            <span className="flex items-center gap-1 text-crimson-400">
              <span className="h-2 w-2 bg-crimson-400" />
              MARKET CVaR
            </span>
            <span className="flex items-center gap-1 text-gold-400">
              <span className="h-2 w-2 bg-gold-400" />
              AMM EXIT HAIRCUT
            </span>
          </div>
        </div>
      )}

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {contributions.map((c) => {
          const mktPct = Math.min(100, (c.componentMarketVarUsd / maxTotal) * 100);
          const liqPct = Math.min(
            100 - mktPct,
            (c.exitHaircutUsd / maxTotal) * 100
          );

          return (
            <div
              key={c.id}
              className="grid grid-cols-[64px_1fr_110px] items-center gap-3 text-xs"
            >
              <div className="font-mono">
                <div className="font-semibold text-slate-100">{c.symbol}</div>
                <div className="text-[10px] text-slate-500">
                  {c.weightPct.toFixed(1)}% wt
                </div>
              </div>

              <div className="relative h-3.5 w-full bg-carbon-950">
                <div
                  className="absolute inset-y-0 left-0 bg-crimson-400/80"
                  style={{ width: `${mktPct}%` }}
                />
                <div
                  className="absolute inset-y-0 bg-gold-400"
                  style={{ left: `${mktPct}%`, width: `${liqPct}%` }}
                />
              </div>

              <div className="text-right font-mono text-[11px] tabular-nums">
                <div className="text-slate-100">{formatUsd(c.componentLvarUsd)}</div>
                <div className="text-[10px] text-gold-400">
                  {c.exitHaircutBps.toFixed(0)} bps exit
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
