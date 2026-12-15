'use client';

import React from 'react';
import type { RwaDislocationRow } from '@/lib/quant/hedge-rwa';

export function RwaDislocationChart({ rows }: { rows: RwaDislocationRow[] }) {
  if (rows.length === 0) return null;

  const maxAbs = Math.max(
    60,
    ...rows.map((r) => Math.max(Math.abs(r.dislocationBps), r.roundTripCostBps * 0.6))
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-carbon-700 px-3 py-1.5 font-mono text-[10px] tracking-wider text-slate-400">
        <span className="font-semibold text-slate-200">
          ONCHAIN RWA PREMIUM / DISCOUNT SPREAD (BPS)
        </span>
        <span className="text-gold-400">GOLD MARK = RT COST</span>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {rows.slice(0, 7).map((r) => {
          const halfPct = 50;
          const barLen = Math.min(48, (Math.abs(r.dislocationBps) / maxAbs) * 48);
          const isPos = r.dislocationBps >= 0;
          const costTick = Math.min(48, (r.roundTripCostBps / maxAbs) * 48);

          return (
            <div
              key={r.poolAddress}
              className="grid grid-cols-[110px_1fr_76px] items-center gap-2 font-mono text-[11px]"
            >
              <span className="truncate font-semibold text-slate-200">
                {r.poolName}
              </span>
              <div className="relative h-3 bg-carbon-950">
                <div className="absolute inset-y-0 left-1/2 w-[1px] bg-carbon-600" />
                <div
                  className={`absolute inset-y-0.5 ${
                    isPos ? 'bg-mint-400' : 'bg-crimson-400'
                  }`}
                  style={{
                    left: isPos ? `${halfPct}%` : `${halfPct - barLen}%`,
                    width: `${barLen}%`,
                  }}
                />
                {/* Round-trip breakeven threshold markers */}
                <div
                  className="absolute inset-y-0 w-[2px] bg-gold-400"
                  style={{ left: `${halfPct + costTick}%` }}
                />
                <div
                  className="absolute inset-y-0 w-[2px] bg-gold-400"
                  style={{ left: `${halfPct - costTick}%` }}
                />
              </div>
              <span
                className={`text-right tabular-nums ${
                  isPos ? 'text-mint-400' : 'text-crimson-400'
                }`}
              >
                {isPos ? '+' : ''}
                {r.dislocationBps.toFixed(1)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
