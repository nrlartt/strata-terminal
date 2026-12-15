'use client';

import React, { useState } from 'react';
import type { DistributionBin } from '@/lib/quant/tail-risk';

interface TailDistributionChartProps {
  bins: DistributionBin[];
  gaussianVarPct: number;
  cornishFisherVarPct: number;
  cvarPct: number;
  skewness: number;
  excessKurtosis: number;
  compactHeader?: boolean;
}

export function TailDistributionChart({
  bins,
  gaussianVarPct,
  cornishFisherVarPct,
  cvarPct,
  skewness,
  excessKurtosis,
  compactHeader = false,
}: TailDistributionChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (bins.length === 0) {
    return (
      <div className="flex h-full min-h-[240px] items-center justify-center font-mono text-xs text-slate-500">
        INSUFFICIENT RETURN SERIES
      </div>
    );
  }

  const width = 760;
  const height = 270;
  const padLeft = 38;
  const padRight = 18;
  const padTop = 26;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const minX = bins[0].minPct;
  const maxX = bins[bins.length - 1].maxPct;
  const maxDensity = Math.max(
    1e-6,
    ...bins.map((b) => Math.max(b.empiricalDensity, b.normalDensity))
  );

  const toX = (pct: number) =>
    padLeft + ((pct - minX) / Math.max(1e-6, maxX - minX)) * plotW;
  const toY = (d: number) => padTop + (1 - d / (maxDensity * 1.12)) * plotH;

  const normalPath = bins
    .map((b, i) => `${i === 0 ? 'M' : 'L'} ${toX(b.centerPct).toFixed(1)} ${toY(b.normalDensity).toFixed(1)}`)
    .join(' ');

  const gX = Math.max(padLeft, Math.min(width - padRight, toX(-gaussianVarPct)));
  const cfX = Math.max(padLeft, Math.min(width - padRight, toX(-cornishFisherVarPct)));
  const esX = Math.max(padLeft, Math.min(width - padRight, toX(-cvarPct)));

  const hovered = hoverIdx !== null ? bins[hoverIdx] : null;

  return (
    <div className="flex h-full flex-col">
      {!compactHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-carbon-700 px-3 py-2 text-[11px]">
          <div className="flex items-center gap-4 font-mono">
            <span className="font-semibold tracking-wider text-slate-200">
              RETURN DISTRIBUTION VS. GAUSSIAN FIT
            </span>
            <span className="text-slate-400">
              SKEW <span className={skewness < 0 ? 'text-crimson-400' : 'text-mint-400'}>{skewness.toFixed(2)}</span>
            </span>
            <span className="text-slate-400">
              KURT <span className="text-gold-400">+{excessKurtosis.toFixed(2)}</span>
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[10px]">
            <span className="flex items-center gap-1 text-cobalt-400">
              <span className="inline-block h-[2px] w-3 bg-cobalt-400" />
              NORMAL PDF
            </span>
            <span className="flex items-center gap-1 text-gold-400">
              <span className="inline-block h-2.5 w-[2px] bg-gold-400" />
              CF-VaR (-{cornishFisherVarPct.toFixed(1)}%)
            </span>
            <span className="flex items-center gap-1 text-crimson-400">
              <span className="inline-block h-2.5 w-[2px] bg-crimson-400" />
              CVaR (-{cvarPct.toFixed(1)}%)
            </span>
          </div>
        </div>
      )}

      <div className="relative flex-1 p-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full select-none">
          {/* Shaded tail loss zone */}
          <rect
            x={padLeft}
            y={padTop}
            width={Math.max(0, cfX - padLeft)}
            height={plotH}
            fill="rgba(255, 71, 87, 0.06)"
          />

          {/* Horizontal baseline grid */}
          {[0.25, 0.5, 0.75].map((f) => {
            const y = padTop + f * plotH;
            return (
              <line
                key={f}
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#151922"
                strokeWidth="1"
              />
            );
          })}

          {/* Empirical histogram bars */}
          {bins.map((b, i) => {
            const x1 = toX(b.minPct);
            const x2 = toX(b.maxPct);
            const barW = Math.max(2, x2 - x1 - 1.5);
            const yTop = toY(b.empiricalDensity);
            const barH = Math.max(1, padTop + plotH - yTop);
            const isHovered = hoverIdx === i;

            return (
              <rect
                key={i}
                x={x1 + 0.75}
                y={yTop}
                width={barW}
                height={barH}
                fill={
                  b.isTail
                    ? isHovered
                      ? '#FF6B78'
                      : 'rgba(255, 71, 87, 0.62)'
                    : isHovered
                      ? '#4C8DFF'
                      : 'rgba(76, 141, 255, 0.28)'
                }
                stroke={b.isTail ? 'rgba(255, 71, 87, 0.9)' : 'rgba(76, 141, 255, 0.5)'}
                strokeWidth="0.7"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            );
          })}

          {/* Gaussian PDF overlay */}
          <path d={normalPath} fill="none" stroke="#4C8DFF" strokeWidth="1.6" />

          {/* Zero line */}
          {minX < 0 && maxX > 0 && (
            <line
              x1={toX(0)}
              y1={padTop}
              x2={toX(0)}
              y2={padTop + plotH}
              stroke="#2B3240"
              strokeWidth="1"
            />
          )}

          {/* Gaussian VaR cut line */}
          <line
            x1={gX}
            y1={padTop}
            x2={gX}
            y2={padTop + plotH}
            stroke="#8B949E"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <text
            x={gX + 3}
            y={padTop + 10}
            fill="#8B949E"
            fontSize="9"
            fontFamily="var(--font-jetbrains-mono), monospace"
          >
            GAUSS
          </text>

          {/* Cornish-Fisher VaR cut line */}
          <line
            x1={cfX}
            y1={padTop}
            x2={cfX}
            y2={padTop + plotH}
            stroke="#F0B429"
            strokeWidth="1.5"
            strokeDasharray="4 2"
          />
          <text
            x={cfX + 3}
            y={padTop + 21}
            fill="#F0B429"
            fontSize="9.5"
            fontFamily="var(--font-jetbrains-mono), monospace"
          >
            CF-VaR
          </text>

          {/* Expected Shortfall (CVaR) cut line */}
          <line
            x1={esX}
            y1={padTop}
            x2={esX}
            y2={padTop + plotH}
            stroke="#FF4757"
            strokeWidth="1.5"
          />
          <text
            x={Math.max(padLeft + 2, esX - 30)}
            y={padTop - 7}
            fill="#FF4757"
            fontSize="9.5"
            fontFamily="var(--font-jetbrains-mono), monospace"
          >
            CVaR
          </text>

          {/* X-axis ticks */}
          {[minX, minX / 2, 0, maxX / 2, maxX].map((val, idx) => (
            <text
              key={idx}
              x={toX(val)}
              y={height - 10}
              textAnchor="middle"
              fill="#6E7681"
              fontSize="10"
              fontFamily="var(--font-jetbrains-mono), monospace"
            >
              {val >= 0 ? `+${val.toFixed(1)}%` : `${val.toFixed(1)}%`}
            </text>
          ))}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute right-4 top-3 border border-carbon-700 bg-carbon-950/95 px-2.5 py-1.5 font-mono text-[10px] text-slate-200">
            <div>
              BIN: [{hovered.minPct.toFixed(2)}%, {hovered.maxPct.toFixed(2)}%]
            </div>
            <div className="text-slate-400">OBS COUNT: {hovered.count}</div>
          </div>
        )}
      </div>
    </div>
  );
}
