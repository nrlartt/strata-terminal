'use client';

import React, { useMemo, useState } from 'react';

export interface MultiSeriesLine {
  label: string;
  color: string;
  dashed?: boolean;
  values: number[];
}

interface MultiSeriesChartProps {
  title: string;
  xLabels: string[];
  lines: MultiSeriesLine[];
  yFormatter?: (v: number) => string;
  height?: number;
}

export function MultiSeriesChart({
  title,
  xLabels,
  lines,
  yFormatter = (v) => v.toFixed(1),
  height = 240,
}: MultiSeriesChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const count = useMemo(
    () => Math.max(0, ...lines.map((l) => l.values.length)),
    [lines]
  );

  const bounds = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const l of lines) {
      for (const v of l.values) {
        if (Number.isFinite(v)) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
    if (min === max) return { min: min * 0.95, max: max * 1.05 || 1 };
    const pad = (max - min) * 0.08;
    return { min: min - pad, max: max + pad };
  }, [lines]);

  if (count < 2) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs text-slate-500">
        INSUFFICIENT DATA SERIES
      </div>
    );
  }

  const width = 760;
  const padLeft = 14;
  const padRight = 72;
  const padTop = 14;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toX = (i: number) => padLeft + (i / Math.max(1, count - 1)) * plotW;
  const toY = (v: number) =>
    padTop + ((bounds.max - v) / Math.max(1e-9, bounds.max - bounds.min)) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = bounds.max - t * (bounds.max - bounds.min);
    return { val, y: padTop + t * plotH };
  });

  const activeIdx = hoverIdx !== null ? Math.min(count - 1, hoverIdx) : count - 1;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-carbon-700 px-3 py-2 text-[11px] font-mono">
        <span className="font-semibold tracking-wider text-slate-200">{title}</span>
        <div className="flex flex-wrap items-center gap-4">
          {lines.map((l) => (
            <div key={l.label} className="flex items-center gap-1.5">
              <span className="h-[2px] w-3" style={{ backgroundColor: l.color }} />
              <span className="text-slate-400">{l.label}:</span>
              <span className="tabular-nums text-slate-100">
                {yFormatter(l.values[activeIdx] ?? 0)}
              </span>
            </div>
          ))}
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
            setHoverIdx(Math.round(norm * (count - 1)));
          }}
        >
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                y1={t.y}
                x2={width - padRight}
                y2={t.y}
                stroke="#151922"
                strokeWidth="1"
              />
              <text
                x={width - padRight + 6}
                y={t.y + 3}
                fill="#6E7681"
                fontSize="9.5"
                fontFamily="var(--font-jetbrains-mono), monospace"
              >
                {yFormatter(t.val)}
              </text>
            </g>
          ))}

          {lines.map((l) => {
            const d = l.values
              .map((v, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`)
              .join(' ');
            return (
              <path
                key={l.label}
                d={d}
                fill="none"
                stroke={l.color}
                strokeWidth="1.65"
                strokeDasharray={l.dashed ? '4 3' : undefined}
              />
            );
          })}

          {hoverIdx !== null && (
            <line
              x1={toX(activeIdx)}
              y1={padTop}
              x2={toX(activeIdx)}
              y2={padTop + plotH}
              stroke="#2B3240"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {[0, Math.floor((count - 1) / 2), count - 1].map((idx) => (
            <text
              key={idx}
              x={toX(idx)}
              y={height - 6}
              textAnchor={idx === 0 ? 'start' : idx === count - 1 ? 'end' : 'middle'}
              fill="#6E7681"
              fontSize="9.5"
              fontFamily="var(--font-jetbrains-mono), monospace"
            >
              {xLabels[idx] ?? ''}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
