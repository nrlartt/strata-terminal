'use client';

import React, { useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { optimizeMinLvarPortfolio } from '@/lib/quant/optimizer';
import type {
  ConfidenceLevel,
  HydratedPosition,
  RiskHorizonDays,
} from '@/lib/quant/tail-risk';
import { formatUsd } from '@/lib/format';

interface RebalancePanelProps {
  positions: HydratedPosition[];
  confidence: ConfidenceLevel;
  horizonDays: RiskHorizonDays;
  barHours: number;
  onSelectMode: (mode: 'waterfall' | 'optimizer') => void;
  onApplyOptimalWeights: (targets: Record<string, number>) => void;
}

export function RebalancePanel({
  positions,
  confidence,
  horizonDays,
  barHours,
  onSelectMode,
  onApplyOptimalWeights,
}: RebalancePanelProps) {
  const opt = useMemo(
    () => optimizeMinLvarPortfolio(positions, confidence, horizonDays, barHours),
    [positions, confidence, horizonDays, barHours]
  );

  const handleApply = () => {
    const map: Record<string, number> = {};
    for (const t of opt.tickets) {
      map[t.id] = Math.round(t.targetUsd);
    }
    onApplyOptimalWeights(map);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-carbon-700 px-3 py-1.5 font-mono text-[10.5px]">
        <div className="flex border border-carbon-700 bg-carbon-950 text-[10px]">
          <button
            type="button"
            onClick={() => onSelectMode('waterfall')}
            className="px-2 py-0.5 text-slate-400 hover:text-slate-200"
          >
            LVaR BREAKDOWN
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('optimizer')}
            className="bg-carbon-800 px-2 py-0.5 font-semibold text-mint-400"
          >
            MIN-LVaR OPTIMIZER
          </button>
        </div>

        <button
          type="button"
          onClick={handleApply}
          disabled={opt.lvarSavingsUsd < 10}
          className="flex items-center gap-1 border border-mint-400/50 bg-mint-400/10 px-2 py-0.5 text-[10px] font-semibold text-mint-400 hover:bg-mint-400/20 disabled:opacity-40"
        >
          <CheckCircle2 className="h-3 w-3" />
          <span>APPLY OPTIMAL WEIGHTS</span>
        </button>
      </div>

      {/* Savings Ribbon */}
      <div className="grid grid-cols-3 divide-x divide-carbon-700 border-b border-carbon-700 bg-carbon-950 font-mono text-[10.5px]">
        <div className="px-2.5 py-1.5">
          <div className="text-[9px] text-slate-500">CURRENT → OPTIMAL LVaR</div>
          <div className="font-semibold tabular-nums text-slate-100">
            {formatUsd(opt.currentLvarUsd, true)} →{' '}
            <span className="text-mint-400">{formatUsd(opt.optimizedLvarUsd, true)}</span>
          </div>
        </div>
        <div className="px-2.5 py-1.5">
          <div className="text-[9px] text-slate-500">LVaR REDUCTION</div>
          <div className="font-semibold tabular-nums text-mint-400">
            -{formatUsd(opt.lvarSavingsUsd)} (-{opt.lvarSavingsPct.toFixed(1)}%)
          </div>
        </div>
        <div className="px-2.5 py-1.5">
          <div className="text-[9px] text-slate-500">AMM HAIRCUT SAVED</div>
          <div className="font-semibold tabular-nums text-gold-400">
            -{formatUsd(opt.haircutSavingsUsd)}
          </div>
        </div>
      </div>

      {/* Rebalance Ticket List */}
      <div className="flex-1 divide-y divide-carbon-700 overflow-y-auto px-3 py-1 font-mono text-[11px] tabular-nums">
        {opt.tickets.map((t) => (
          <div
            key={t.id}
            className="grid grid-cols-[62px_1fr_92px_95px] items-center gap-2 py-1.5"
          >
            <div>
              <div className="font-semibold text-slate-100">{t.symbol}</div>
              <div className="text-[9.5px] text-slate-500">
                {t.currentWeightPct.toFixed(0)}% → {t.targetWeightPct.toFixed(0)}%
              </div>
            </div>

            <div className="space-y-1">
              <div className="h-1.5 w-full bg-carbon-950">
                <div
                  className="h-full bg-slate-600"
                  style={{ width: `${Math.min(100, t.currentWeightPct)}%` }}
                />
              </div>
              <div className="h-1.5 w-full bg-carbon-950">
                <div
                  className="h-full bg-mint-400"
                  style={{ width: `${Math.min(100, t.targetWeightPct)}%` }}
                />
              </div>
            </div>

            <div className="text-right text-[10.5px] text-slate-300">
              {formatUsd(t.targetUsd, true)}
            </div>

            <div className="text-right">
              <span
                className={`px-1.5 py-0.5 text-[10px] font-semibold ${
                  t.action === 'BUY'
                    ? 'bg-mint-400/15 text-mint-400'
                    : t.action === 'SELL'
                      ? 'bg-crimson-400/15 text-crimson-400'
                      : 'bg-carbon-800 text-slate-400'
                }`}
              >
                {t.action === 'HOLD'
                  ? 'HOLD'
                  : `${t.action} ${formatUsd(Math.abs(t.deltaUsd), true)}`}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
