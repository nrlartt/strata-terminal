'use client';

import React, { useMemo, useState } from 'react';
import { computeCorrelationMatrix } from '@/lib/quant/correlation';
import type { HydratedPosition } from '@/lib/quant/tail-risk';
import { formatUsd } from '@/lib/format';
import { CorrelationHeatmap } from '@/components/viz/CorrelationHeatmap';
import { MultiSeriesChart } from '@/components/viz/MultiSeriesChart';

interface CorrelationViewProps {
  positions: HydratedPosition[];
  barHours: number;
}

const LINE_COLORS = ['#4C8DFF', '#00D182', '#F0B429', '#FF4757', '#A78BFA', '#38BDF8'];

export function CorrelationView({ positions, barHours }: CorrelationViewProps) {
  const [contagion, setContagion] = useState(0);

  const corr = useMemo(
    () => computeCorrelationMatrix(positions, contagion, barHours),
    [positions, contagion, barHours]
  );

  const curveLabels = useMemo(() => {
    const len = corr.indexedCurves[0]?.series.length ?? 0;
    const unit = barHours >= 24 ? 'd' : 'h';
    const step = barHours >= 24 ? 1 : 1;
    return Array.from(
      { length: len },
      (_, i) => `-${Math.max(0, (len - 1 - i) * step)}${unit}`
    );
  }, [corr.indexedCurves, barHours]);

  return (
    <div className="flex h-full flex-col divide-y divide-carbon-700 overflow-hidden bg-carbon-950">
      {/* Top Bar: Contagion Slider & Diversification KPIs */}
      <div className="grid shrink-0 grid-cols-1 divide-y divide-carbon-700 bg-carbon-900 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        <div className="flex items-center justify-between gap-4 px-3 py-2 lg:col-span-6">
          <div className="font-mono">
            <div className="text-[10px] tracking-wider text-slate-400">
              TAIL CONTAGION STRESS (ρ → 0.95)
            </div>
            <div className="text-xs font-semibold tabular-nums text-slate-100">
              INTENSITY: {(contagion * 100).toFixed(0)}%
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={contagion}
            onChange={(e) => setContagion(Number(e.target.value))}
            className="h-1.5 w-52 cursor-pointer accent-cobalt-400"
          />
          <div className="flex gap-1 font-mono text-[10px]">
            {[0, 0.5, 1].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setContagion(v)}
                className={`border px-2 py-0.5 ${
                  Math.abs(contagion - v) < 0.01
                    ? 'border-cobalt-400 bg-carbon-800 text-cobalt-400'
                    : 'border-carbon-700 bg-carbon-950 text-slate-400'
                }`}
              >
                {v === 0 ? 'EMPIRICAL' : v === 0.5 ? '50% STRESS' : 'PANIC 100%'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-carbon-700 font-mono lg:col-span-6">
          <div className="px-3 py-1.5">
            <div className="text-[9.5px] text-slate-500">BASELINE / STRESSED VOL</div>
            <div className="text-sm font-semibold tabular-nums text-slate-100">
              {corr.baselineAnnVolPct.toFixed(1)}%{' '}
              <span className="text-crimson-400">
                → {corr.stressedAnnVolPct.toFixed(1)}%
              </span>
            </div>
          </div>
          <div className="px-3 py-1.5">
            <div className="text-[9.5px] text-slate-500">DIVERSIFICATION SHIELD</div>
            <div className="text-sm font-semibold tabular-nums text-mint-400">
              +{formatUsd(corr.diversificationBenefitUsd)}
            </div>
          </div>
          <div className="px-3 py-1.5">
            <div className="text-[9.5px] text-slate-500">LOST IN CONTAGION</div>
            <div className="text-sm font-semibold tabular-nums text-crimson-400">
              -{formatUsd(corr.diversificationLostUsd)}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: Correlation Matrix (Left) + Indexed Performance & Underwater Drawdown (Right) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-carbon-700 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        <div className="bg-carbon-900 lg:col-span-6">
          <CorrelationHeatmap
            symbols={corr.symbols}
            matrix={contagion > 0 ? corr.stressedMatrix : corr.baselineMatrix}
            title={
              contagion > 0
                ? `STRESSED CORRELATION MATRIX (θ=${(contagion * 100).toFixed(0)}%)`
                : 'EMPIRICAL LOG-RETURN CORRELATION MATRIX'
            }
          />
        </div>

        <div className="grid min-h-0 grid-rows-2 divide-y divide-carbon-700 bg-carbon-900 lg:col-span-6">
          <div className="min-h-0">
            <MultiSeriesChart
              title="NORMALIZED PERFORMANCE (BASE = 100)"
              xLabels={curveLabels}
              lines={corr.indexedCurves.slice(0, 6).map((c, idx) => ({
                label: c.symbol,
                color: LINE_COLORS[idx % LINE_COLORS.length],
                values: c.series,
              }))}
              yFormatter={(v) => v.toFixed(1)}
              height={185}
            />
          </div>
          <div className="min-h-0">
            <MultiSeriesChart
              title={`PORTFOLIO UNDERWATER DRAWDOWN (MAX -${corr.maxPortfolioDrawdownPct.toFixed(2)}%)`}
              xLabels={curveLabels}
              lines={[
                {
                  label: 'Drawdown %',
                  color: '#FF4757',
                  values: corr.portfolioUnderwaterDrawdownPct,
                },
              ]}
              yFormatter={(v) => `${v.toFixed(1)}%`}
              height={185}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
