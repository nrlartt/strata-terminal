'use client';

import React, { useState } from 'react';
import type { ExecutionSlicePoint } from '@/lib/quant/almgren-chriss';
import { formatUsd } from '@/lib/format';

interface TrajectoryChartProps {
  title: string;
  trajectory: ExecutionSlicePoint[];
  optimalCostUsd: number;
  savingsVsDumpUsd: number;
}

export function TrajectoryChart({
  title,
  trajectory,
  optimalCostUsd,
  savingsVsDumpUsd,
}: TrajectoryChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (trajectory.length < 2) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs text-slate-500">
        INSUFFICIENT TRAJECTORY
      </div>
    );
  }

  const width = 740;
  const height = 250;
  const padLeft = 14;
  const padRight = 72;
  const padTop = 16;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxNotional = Math.max(1, trajectory[0].optimalRemainingUsd);
  const maxSlice = Math.max(1, ...trajectory.map((t) => t.optimalSliceUsd));
  const n = trajectory.length;

  const toX = (i: number) => padLeft + (i / Math.max(1, n - 1)) * plotW;
  const toY = (val: number) => padTop + (1 - val / (maxNotional * 1.05)) * plotH;

  const makePath = (getter: (pt: ExecutionSlicePoint) => number) =>
    trajectory
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(getter(pt)).toFixed(1)}`)
      .join(' ');

  const active = hoverIdx !== null ? trajectory[hoverIdx] : null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-carbon-700 px-3 py-2 font-mono text-[11px]">
        <span className="font-semibold tracking-wider text-slate-200">{title}</span>
        <div className="flex flex-wrap items-center gap-4 text-[10px] tabular-nums">
          <span className="flex items-center gap-1.5 text-mint-400">
            <span className="h-[2px] w-3 bg-mint-400" />
            {active
              ? `AC REM: ${formatUsd(active.optimalRemainingUsd, true)}`
              : `AC COST: ${formatUsd(optimalCostUsd)}`}
          </span>
          <span className="flex items-center gap-1.5 text-cobalt-400">
            <span className="h-[2px] w-3 bg-cobalt-400" />
            {active
              ? `TWAP: ${formatUsd(active.twapRemainingUsd, true)}`
              : 'LINEAR TWAP'}
          </span>
          <span className="flex items-center gap-1.5 text-gold-400">
            {active
              ? `SLICE #${active.step}: ${formatUsd(active.optimalSliceUsd)}`
              : `SAVES +${formatUsd(savingsVsDumpUsd, true)}`}
          </span>
        </div>
      </div>

      <div className="flex-1 p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-full w-full select-none"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            const norm = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
            setHoverIdx(Math.round(norm * (n - 1)));
          }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const val = maxNotional * (1 - f);
            const y = padTop + f * plotH;
            return (
              <g key={f}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#151922"
                  strokeWidth="1"
                />
                <text
                  x={width - padRight + 6}
                  y={y + 3}
                  fill="#6E7681"
                  fontSize="9.5"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  {formatUsd(val, true)}
                </text>
              </g>
            );
          })}

          {/* Slice notional bars along bottom 28% */}
          {trajectory.slice(1).map((pt, idx) => {
            const i = idx + 1;
            const barH = (pt.optimalSliceUsd / maxSlice) * (plotH * 0.28);
            const barW = Math.max(4, plotW / n - 4);
            return (
              <rect
                key={pt.step}
                x={toX(i) - barW / 2}
                y={padTop + plotH - barH}
                width={barW}
                height={barH}
                fill={hoverIdx === i ? 'rgba(0, 209, 130, 0.45)' : 'rgba(0, 209, 130, 0.18)'}
              />
            );
          })}

          <path
            d={makePath((p) => p.instantRemainingUsd)}
            fill="none"
            stroke="#FF4757"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <path
            d={makePath((p) => p.twapRemainingUsd)}
            fill="none"
            stroke="#4C8DFF"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          <path
            d={makePath((p) => p.optimalRemainingUsd)}
            fill="none"
            stroke="#00D182"
            strokeWidth="2"
          />

          {hoverIdx !== null && (
            <line
              x1={toX(hoverIdx)}
              y1={padTop}
              x2={toX(hoverIdx)}
              y2={padTop + plotH}
              stroke="#2B3240"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {[0, Math.floor((n - 1) / 2), n - 1].map((idx) => (
            <text
              key={idx}
              x={toX(idx)}
              y={height - 6}
              textAnchor={idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}
              fill="#6E7681"
              fontSize="9.5"
              fontFamily="var(--font-jetbrains-mono), monospace"
            >
              +{trajectory[idx].hourOffset}h
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
