'use client';

import React, { useState } from 'react';

interface CorrelationHeatmapProps {
  symbols: string[];
  matrix: number[][];
  title: string;
}

function corrToColor(rho: number, isDiag: boolean): string {
  if (isDiag) return '#151922';
  if (rho >= 0) {
    const intensity = Math.min(1, rho);
    // Warm amber/crimson heat as correlation -> +1 (contagion risk)
    const r = Math.round(17 + intensity * (255 - 17));
    const g = Math.round(20 + intensity * (71 - 20));
    const b = Math.round(26 + intensity * (87 - 26));
    return `rgba(${r}, ${g}, ${b}, ${0.22 + intensity * 0.62})`;
  }
  const intensity = Math.min(1, Math.abs(rho));
  // Mint emerald for negative correlation (true hedge / diversification)
  return `rgba(0, 209, 130, ${0.18 + intensity * 0.6})`;
}

export function CorrelationHeatmap({
  symbols,
  matrix,
  title,
}: CorrelationHeatmapProps) {
  const [hoverCell, setHoverCell] = useState<{ i: number; j: number } | null>(null);

  if (symbols.length === 0) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs text-slate-500">
        NO VOLATILE ASSETS FOR CORRELATION MATRIX
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-carbon-700 px-3 py-2 text-[11px] font-mono">
        <span className="font-semibold tracking-wider text-slate-200">{title}</span>
        <div className="flex items-center gap-4">
          <div className="hidden items-center gap-1.5 text-[9.5px] text-slate-500 sm:flex">
            <span className="text-mint-400">-1.0</span>
            <span className="inline-block h-2 w-12 bg-gradient-to-r from-[#00D182] via-[#151922] to-[#FF4757]" />
            <span className="text-crimson-400">+1.0</span>
          </div>
          <span className="text-slate-400">
            {hoverCell
              ? `${symbols[hoverCell.i]} × ${symbols[hoverCell.j]} = ${matrix[hoverCell.i][hoverCell.j].toFixed(3)}`
              : 'HOVER CELL'}
          </span>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center overflow-auto p-3">
        <table className="border-collapse font-mono text-[11px] tabular-nums">
          <thead>
            <tr>
              <th className="p-1.5" />
              {symbols.map((s) => (
                <th
                  key={s}
                  className="min-w-[54px] px-1.5 py-1.5 text-center text-[10px] font-semibold tracking-wider text-slate-400"
                >
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {symbols.map((rowSym, i) => (
              <tr key={rowSym}>
                <td className="px-2 py-1.5 text-right text-[10px] font-semibold tracking-wider text-slate-400">
                  {rowSym}
                </td>
                {symbols.map((colSym, j) => {
                  const val = matrix[i]?.[j] ?? 0;
                  const isDiag = i === j;
                  const isActive = hoverCell?.i === i && hoverCell?.j === j;
                  return (
                    <td
                      key={colSym}
                      onMouseEnter={() => setHoverCell({ i, j })}
                      onMouseLeave={() => setHoverCell(null)}
                      style={{ backgroundColor: corrToColor(val, isDiag) }}
                      className={`h-11 min-w-[54px] border border-carbon-700 text-center transition-colors ${
                        isDiag
                          ? 'text-slate-500'
                          : Math.abs(val) > 0.65
                            ? 'font-semibold text-white'
                            : 'text-slate-200'
                      } ${isActive ? 'ring-1 ring-inset ring-cobalt-400' : ''}`}
                    >
                      {val.toFixed(2)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
