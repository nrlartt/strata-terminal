'use client';

import React, { useState } from 'react';
import type { FrontierPoint } from '@/lib/quant/almgren-chriss';
import { formatUsd } from '@/lib/format';

interface ExecutionFrontierChartProps {
  frontier: FrontierPoint[];
  currentCostUsd: number;
  currentStdUsd: number;
  twapCostUsd: number;
  twapStdUsd: number;
  dumpCostUsd: number;
}

export function ExecutionFrontierChart({
  frontier,
  currentCostUsd,
  currentStdUsd,
  twapCostUsd,
  twapStdUsd,
  dumpCostUsd,
}: ExecutionFrontierChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (frontier.length < 2) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs text-slate-500">
        INSUFFICIENT FRONTIER DATA
      </div>
    );
  }

  // Sort frontier by ascending Timing Risk (costStdUsd) left -> right
  const sorted = [...frontier].sort((a, b) => a.costStdUsd - b.costStdUsd);

  const width = 560;
  const height = 250;
  const padLeft = 18;
  const padRight = 68;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allX = [...sorted.map((p) => p.costStdUsd), currentStdUsd, twapStdUsd, 0];
  const allY = [...sorted.map((p) => p.expectedCostUsd), currentCostUsd, twapCostUsd];
  const minX = 0;
  const maxX = Math.max(1, ...allX) * 1.08;
  const minY = Math.min(...allY) * 0.94;
  const maxY = Math.max(...allY, minY + 1) * 1.08;

  const toX = (risk: number) =>
    padLeft + ((risk - minX) / Math.max(1e-6, maxX - minX)) * plotW;
  const toY = (cost: number) =>
    padTop + ((maxY - cost) / Math.max(1e-6, maxY - minY)) * plotH;

  const pathD = sorted
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.costStdUsd).toFixed(1)} ${toY(p.expectedCostUsd).toFixed(1)}`)
    .join(' ');

  const hovered = hoverIdx !== null ? sorted[hoverIdx] : null;
  const curX = toX(currentStdUsd);
  const curY = toY(currentCostUsd);
  const twapX = toX(twapStdUsd);
  const twapY = toY(twapCostUsd);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-carbon-700 px-3 py-2 font-mono text-[11px]">
        <span className="font-semibold tracking-wider text-slate-200">
          PARETO EXECUTION FRONTIER (COST VS. TIMING RISK σ)
        </span>
        <div className="flex items-center gap-3 text-[10px]">
          <span className="flex items-center gap-1 text-mint-400">
            <span className="h-2 w-2 rounded-full bg-mint-400" />
            ACTIVE λ
          </span>
          <span className="flex items-center gap-1 text-cobalt-400">
            <span className="h-2 w-2 rounded-full bg-cobalt-400" />
            TWAP
          </span>
          <span className="text-crimson-400">
            DUMP: {formatUsd(dumpCostUsd, true)}
          </span>
        </div>
      </div>

      <div className="relative flex-1 p-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full select-none">
          {[0, 0.33, 0.66, 1].map((t) => {
            const val = maxY - t * (maxY - minY);
            const y = padTop + t * plotH;
            return (
              <g key={t}>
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
                  fontSize="9"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  {formatUsd(val)}
                </text>
              </g>
            );
          })}

          {/* Frontier curve */}
          <path d={pathD} fill="none" stroke="#F0B429" strokeWidth="1.75" />

          {/* Individual lambda nodes */}
          {sorted.map((p, idx) => (
            <circle
              key={idx}
              cx={toX(p.costStdUsd)}
              cy={toY(p.expectedCostUsd)}
              r={hoverIdx === idx ? 4.5 : 2.5}
              fill="#F0B429"
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          ))}

          {/* TWAP Marker */}
          <circle
            cx={twapX}
            cy={twapY}
            r={4.5}
            fill="#0B0D11"
            stroke="#4C8DFF"
            strokeWidth="2"
          />

          {/* Active Lambda Operating Point */}
          <circle
            cx={curX}
            cy={curY}
            r={7}
            fill="rgba(0, 209, 130, 0.18)"
            stroke="#00D182"
            strokeWidth="1.5"
          />
          <circle cx={curX} cy={curY} r={3} fill="#00D182" />

          {/* X-axis risk ticks */}
          {[0, maxX * 0.5, maxX].map((val, idx) => (
            <text
              key={idx}
              x={toX(val)}
              y={height - 8}
              textAnchor={idx === 0 ? 'start' : idx === 2 ? 'end' : 'middle'}
              fill="#6E7681"
              fontSize="9"
              fontFamily="var(--font-jetbrains-mono), monospace"
            >
              σ {formatUsd(val, true)}
            </text>
          ))}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute right-4 top-3 border border-carbon-700 bg-carbon-950/95 px-2.5 py-1.5 font-mono text-[10px] text-slate-200">
            <div>λ = {hovered.lambda === 0 ? '0 (TWAP)' : hovered.lambda.toExponential(1)}</div>
            <div className="text-gold-400">COST: {formatUsd(hovered.expectedCostUsd)}</div>
            <div className="text-slate-400">RISK σ: {formatUsd(hovered.costStdUsd)}</div>
            <div className="text-mint-400">1ST SLICE: {hovered.frontLoadPct.toFixed(1)}%</div>
          </div>
        )}
      </div>
    </div>
  );
}
