'use client';

import React, { useMemo, useState } from 'react';
import { runVarBacktest } from '@/lib/quant/var-backtest';
import type { ConfidenceLevel } from '@/lib/quant/tail-risk';

import type { RiskLeftChartMode } from '@/components/viz/MonteCarloFanChart';

interface VarBacktestChartProps {
  portfolioReturns: number[];
  confidence: ConfidenceLevel;
  onSelectMode: (mode: RiskLeftChartMode) => void;
}

export function VarBacktestChart({
  portfolioReturns,
  confidence,
  onSelectMode,
}: VarBacktestChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const bt = useMemo(
    () => runVarBacktest(portfolioReturns, confidence),
    [portfolioReturns, confidence]
  );

  const width = 760;
  const height = 270;
  const padLeft = 40;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minY, maxY } = useMemo(() => {
    if (bt.points.length === 0) return { minY: -5, maxY: 5 };
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of bt.points) {
      lo = Math.min(lo, p.realizedReturnPct, p.cfVarLimitPct, p.gaussianVarLimitPct);
      hi = Math.max(hi, p.realizedReturnPct, 0.5);
    }
    const pad = Math.max(0.5, (hi - lo) * 0.1);
    return { minY: lo - pad, maxY: hi + pad };
  }, [bt.points]);

  const toX = (i: number) =>
    padLeft + (i / Math.max(1, bt.points.length - 1)) * plotW;
  const toY = (pct: number) =>
    padTop + ((maxY - pct) / Math.max(1e-6, maxY - minY)) * plotH;

  const zeroY = toY(0);
  const barW = Math.max(1.8, plotW / Math.max(1, bt.points.length) - 1);

  const gaussPath = bt.points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.gaussianVarLimitPct).toFixed(1)}`
    )
    .join(' ');
  const cfPath = bt.points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.cfVarLimitPct).toFixed(1)}`
    )
    .join(' ');

  const hovered = hoverIdx !== null ? bt.points[hoverIdx] : null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-carbon-700 px-3 py-1.5 font-mono text-[10.5px]">
        <div className="flex items-center gap-2">
          <div className="flex border border-carbon-700 bg-carbon-950 text-[10px]">
            <button
              type="button"
              onClick={() => onSelectMode('distribution')}
              className="px-2 py-0.5 text-slate-400 hover:text-slate-200"
            >
              DISTRIBUTION
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('backtest')}
              className="bg-carbon-800 px-2 py-0.5 font-semibold text-cobalt-400"
            >
              VaR BACKTEST
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('montecarlo')}
              className="px-2 py-0.5 text-slate-400 hover:text-slate-200"
            >
              MONTE CARLO
            </button>
          </div>
          <span className="text-slate-400">
            OBS {bt.totalObs} · EXP {bt.expectedBreaches.toFixed(1)}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[10px] tabular-nums">
          <span className={bt.gaussianPassed ? 'text-slate-300' : 'text-crimson-400'}>
            GAUSS: {bt.gaussianBreaches} ({bt.gaussianPassed ? 'PASS' : 'FAIL'} · LR{' '}
            {bt.gaussianLrPof.toFixed(2)})
          </span>
          <span className={bt.cfPassed ? 'text-mint-400' : 'text-gold-400'}>
            CF-VaR: {bt.cfBreaches} ({bt.cfPassed ? 'PASS' : 'FAIL'} · LR{' '}
            {bt.cfLrPof.toFixed(2)})
          </span>
        </div>
      </div>

      {bt.points.length < 4 ? (
        <div className="flex flex-1 items-center justify-center font-mono text-xs text-slate-500">
          INSUFFICIENT SERIES FOR OUT-OF-SAMPLE BACKTEST
        </div>
      ) : (
        <div className="relative flex-1 p-2">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-full w-full select-none"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[maxY, 0, minY].map((val, idx) => (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={toY(val)}
                  x2={width - padRight}
                  y2={toY(val)}
                  stroke={val === 0 ? '#2B3240' : '#151922'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 5}
                  y={toY(val) + 3}
                  textAnchor="end"
                  fill="#6E7681"
                  fontSize="9"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  {val >= 0 ? `+${val.toFixed(1)}%` : `${val.toFixed(1)}%`}
                </text>
              </g>
            ))}

            {bt.points.map((p, i) => {
              const x = toX(i) - barW / 2;
              const yVal = toY(p.realizedReturnPct);
              const top = Math.min(zeroY, yVal);
              const h = Math.max(1, Math.abs(yVal - zeroY));
              const fill = p.cfBreach
                ? '#FF4757'
                : p.gaussianBreach
                  ? '#F0B429'
                  : p.realizedReturnPct >= 0
                    ? 'rgba(0, 209, 130, 0.45)'
                    : 'rgba(76, 141, 255, 0.25)';

              return (
                <g key={p.index} onMouseEnter={() => setHoverIdx(i)}>
                  <rect x={x} y={top} width={barW} height={h} fill={fill} />
                  {p.cfBreach && (
                    <circle cx={toX(i)} cy={yVal} r={2.8} fill="#FF4757" />
                  )}
                </g>
              );
            })}

            <path
              d={gaussPath}
              fill="none"
              stroke="#8B949E"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            <path d={cfPath} fill="none" stroke="#F0B429" strokeWidth="1.6" />
          </svg>

          {hovered && (
            <div className="pointer-events-none absolute right-4 top-3 border border-carbon-700 bg-carbon-950/95 px-2.5 py-1.5 font-mono text-[10px] text-slate-200">
              <div>BAR #{hovered.index}</div>
              <div
                className={
                  hovered.realizedReturnPct >= 0 ? 'text-mint-400' : 'text-crimson-400'
                }
              >
                RETURN: {hovered.realizedReturnPct.toFixed(2)}%
              </div>
              <div className="text-gold-400">
                CF LIMIT: {hovered.cfVarLimitPct.toFixed(2)}%
              </div>
              <div className="text-slate-400">
                GAUSS LIMIT: {hovered.gaussianVarLimitPct.toFixed(2)}%
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
