'use client';

import React, { useMemo, useState } from 'react';
import { runBlockBootstrapMonteCarlo } from '@/lib/quant/monte-carlo';
import { formatUsd } from '@/lib/format';

export type RiskLeftChartMode = 'distribution' | 'backtest' | 'montecarlo';

interface MonteCarloFanChartProps {
  portfolioReturns: number[];
  initialUsd: number;
  barHours: number;
  onSelectMode: (mode: RiskLeftChartMode) => void;
}

export function MonteCarloFanChart({
  portfolioReturns,
  initialUsd,
  barHours,
  onSelectMode,
}: MonteCarloFanChartProps) {
  const [hoverDay, setHoverDay] = useState<number | null>(null);

  const mc = useMemo(
    () => runBlockBootstrapMonteCarlo(portfolioReturns, initialUsd, barHours, 30, 1000, 4),
    [portfolioReturns, initialUsd, barHours]
  );

  const width = 760;
  const height = 270;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 22;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minY, maxY } = useMemo(() => {
    if (mc.series.length === 0) return { minY: 0, maxY: 1 };
    let lo = Infinity;
    let hi = -Infinity;
    for (const pt of mc.series) {
      lo = Math.min(lo, pt.p01);
      hi = Math.max(hi, pt.p95);
    }
    const span = Math.max(initialUsd * 0.05, hi - lo);
    return {
      minY: Math.max(0, lo - span * 0.08),
      maxY: hi + span * 0.08,
    };
  }, [mc.series, initialUsd]);

  const toX = (day: number) =>
    padLeft + (day / Math.max(1, mc.horizonDays)) * plotW;
  const toY = (val: number) =>
    padTop + ((maxY - val) / Math.max(1e-6, maxY - minY)) * plotH;

  const outerFanPoints = useMemo(() => {
    if (mc.series.length < 2) return '';
    const upper = mc.series.map((p) => `${toX(p.day).toFixed(1)},${toY(p.p95).toFixed(1)}`);
    const lower = [...mc.series]
      .reverse()
      .map((p) => `${toX(p.day).toFixed(1)},${toY(p.p05).toFixed(1)}`);
    return [...upper, ...lower].join(' ');
  }, [mc.series, maxY, minY]);

  const innerFanPoints = useMemo(() => {
    if (mc.series.length < 2) return '';
    const upper = mc.series.map((p) => `${toX(p.day).toFixed(1)},${toY(p.p75).toFixed(1)}`);
    const lower = [...mc.series]
      .reverse()
      .map((p) => `${toX(p.day).toFixed(1)},${toY(p.p25).toFixed(1)}`);
    return [...upper, ...lower].join(' ');
  }, [mc.series, maxY, minY]);

  const p50Path = mc.series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.day).toFixed(1)} ${toY(p.p50).toFixed(1)}`)
    .join(' ');
  const p01Path = mc.series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.day).toFixed(1)} ${toY(p.p01).toFixed(1)}`)
    .join(' ');

  const hovered = hoverDay !== null ? mc.series[hoverDay] : null;
  const baseY = toY(mc.initialUsd);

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
              className="px-2 py-0.5 text-slate-400 hover:text-slate-200"
            >
              VaR BACKTEST
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('montecarlo')}
              className="bg-carbon-800 px-2 py-0.5 font-semibold text-cobalt-400"
            >
              MONTE CARLO
            </button>
          </div>
          <span className="text-slate-400">
            {mc.paths.toLocaleString()} PATHS · {mc.horizonDays}D · BLK {mc.blockSize}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[10px] tabular-nums">
          <span className="text-gold-400">
            P(LOSS) {mc.probLossPct.toFixed(1)}%
          </span>
          <span className="text-crimson-400">
            P(DD ≥15%) {mc.probDrawdown15Pct.toFixed(1)}%
          </span>
          <span className="text-mint-400">
            P05 {formatUsd(mc.terminalP05Usd, true)}
          </span>
        </div>
      </div>

      {portfolioReturns.length < 4 ? (
        <div className="flex flex-1 items-center justify-center font-mono text-xs text-slate-500">
          INSUFFICIENT RETURN SERIES FOR BLOCK-BOOTSTRAP SIMULATION
        </div>
      ) : (
        <div className="relative flex-1 p-2">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-full w-full select-none"
            onMouseLeave={() => setHoverDay(null)}
          >
            {[maxY, (maxY + minY) / 2, minY].map((val, idx) => (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={toY(val)}
                  x2={width - padRight}
                  y2={toY(val)}
                  stroke="#151922"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={toY(val) + 3}
                  textAnchor="end"
                  fill="#6E7681"
                  fontSize="9"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  {formatUsd(val, true)}
                </text>
              </g>
            ))}

            {/* Initial notional reference line */}
            <line
              x1={padLeft}
              y1={baseY}
              x2={width - padRight}
              y2={baseY}
              stroke="#2B3240"
              strokeWidth="1"
              strokeDasharray="4 4"
            />

            {/* Day axis ticks */}
            {[0, 5, 10, 15, 20, 25, 30].map((d) => (
              <text
                key={d}
                x={toX(d)}
                y={height - 8}
                textAnchor="middle"
                fill="#6E7681"
                fontSize="9"
                fontFamily="var(--font-jetbrains-mono), monospace"
              >
                D+{d}
              </text>
            ))}

            {outerFanPoints && (
              <polygon points={outerFanPoints} fill="rgba(76, 141, 255, 0.13)" />
            )}
            {innerFanPoints && (
              <polygon points={innerFanPoints} fill="rgba(76, 141, 255, 0.24)" />
            )}

            <path d={p50Path} fill="none" stroke="#00D182" strokeWidth="1.9" />
            <path
              d={p01Path}
              fill="none"
              stroke="#FF4757"
              strokeWidth="1.4"
              strokeDasharray="4 2"
            />

            {/* Hover slices */}
            {mc.series.map((pt) => {
              const colW = plotW / Math.max(1, mc.horizonDays);
              return (
                <rect
                  key={pt.day}
                  x={toX(pt.day) - colW / 2}
                  y={padTop}
                  width={colW}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverDay(pt.day)}
                />
              );
            })}

            {hovered && (
              <g pointerEvents="none">
                <line
                  x1={toX(hovered.day)}
                  y1={padTop}
                  x2={toX(hovered.day)}
                  y2={height - padBottom}
                  stroke="#4C8DFF"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <circle cx={toX(hovered.day)} cy={toY(hovered.p50)} r={3} fill="#00D182" />
                <circle cx={toX(hovered.day)} cy={toY(hovered.p01)} r={3} fill="#FF4757" />
              </g>
            )}
          </svg>

          {hovered && (
            <div className="pointer-events-none absolute right-4 top-3 border border-carbon-700 bg-carbon-950/95 px-2.5 py-1.5 font-mono text-[10px] tabular-nums text-slate-200">
              <div className="font-semibold text-cobalt-400">DAY +{hovered.day}</div>
              <div className="text-slate-300">P95: {formatUsd(hovered.p95, true)}</div>
              <div className="text-mint-400">P50: {formatUsd(hovered.p50, true)}</div>
              <div className="text-gold-400">P05: {formatUsd(hovered.p05, true)}</div>
              <div className="text-crimson-400">P01: {formatUsd(hovered.p01, true)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
