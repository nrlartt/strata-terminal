'use client';

import React, { useState } from 'react';
import type {
  ConfidenceLevel,
  HydratedPosition,
  RiskHorizonDays,
  StressRegimeId,
  TailRiskSummary,
} from '@/lib/quant/tail-risk';
import { formatUsd } from '@/lib/format';
import { TailDistributionChart } from '@/components/viz/TailDistributionChart';
import { VarBacktestChart } from '@/components/viz/VarBacktestChart';
import {
  MonteCarloFanChart,
  type RiskLeftChartMode,
} from '@/components/viz/MonteCarloFanChart';
import { LvarWaterfallChart } from '@/components/viz/LvarWaterfallChart';
import { RebalancePanel } from '@/components/viz/RebalancePanel';

interface RiskMatrixViewProps {
  risk: TailRiskSummary;
  positions: HydratedPosition[];
  confidence: ConfidenceLevel;
  horizonDays: RiskHorizonDays;
  barHours: number;
  activeRegime: StressRegimeId;
  onSelectRegime: (regime: StressRegimeId) => void;
  onJumpToOptimalExit: (assetId: string) => void;
  onApplyOptimalWeights: (targets: Record<string, number>) => void;
}

export function RiskMatrixView({
  risk,
  positions,
  confidence,
  horizonDays,
  barHours,
  activeRegime,
  onSelectRegime,
  onJumpToOptimalExit,
  onApplyOptimalWeights,
}: RiskMatrixViewProps) {
  const [leftMode, setLeftMode] = useState<RiskLeftChartMode>('distribution');
  const [rightMode, setRightMode] = useState<'waterfall' | 'optimizer'>('waterfall');

  return (
    <div className="flex h-full flex-col divide-y divide-carbon-700 overflow-hidden bg-carbon-950">
      {/* Top 2-pane analytical charts */}
      <div className="grid min-h-[295px] flex-1 grid-cols-1 divide-y divide-carbon-700 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        <div className="flex flex-col bg-carbon-900 lg:col-span-7">
          {leftMode === 'distribution' ? (
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-carbon-700 px-3 py-1.5 font-mono text-[10.5px]">
                <div className="flex border border-carbon-700 bg-carbon-950 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setLeftMode('distribution')}
                    className="bg-carbon-800 px-2 py-0.5 font-semibold text-cobalt-400"
                  >
                    DISTRIBUTION
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftMode('backtest')}
                    className="px-2 py-0.5 text-slate-400 hover:text-slate-200"
                  >
                    VaR BACKTEST
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftMode('montecarlo')}
                    className="px-2 py-0.5 text-slate-400 hover:text-slate-200"
                  >
                    MONTE CARLO
                  </button>
                </div>
                <span className="text-[10px] text-slate-400">
                  SKEW {risk.skewness.toFixed(2)} · KURT +{risk.excessKurtosis.toFixed(2)}
                </span>
              </div>
              <div className="min-h-0 flex-1">
                <TailDistributionChart
                  bins={risk.histogram}
                  gaussianVarPct={risk.gaussianVarPct}
                  cornishFisherVarPct={risk.cornishFisherVarPct}
                  cvarPct={risk.expectedShortfallPct}
                  skewness={risk.skewness}
                  excessKurtosis={risk.excessKurtosis}
                  compactHeader
                />
              </div>
            </div>
          ) : leftMode === 'backtest' ? (
            <VarBacktestChart
              portfolioReturns={risk.portfolioHourlyReturns}
              confidence={confidence}
              onSelectMode={setLeftMode}
            />
          ) : (
            <MonteCarloFanChart
              portfolioReturns={risk.portfolioHourlyReturns}
              initialUsd={risk.markValueUsd}
              barHours={barHours}
              onSelectMode={setLeftMode}
            />
          )}
        </div>

        <div className="flex flex-col bg-carbon-900 lg:col-span-5">
          {rightMode === 'waterfall' ? (
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-carbon-700 px-3 py-1.5 font-mono text-[10.5px]">
                <div className="flex border border-carbon-700 bg-carbon-950 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setRightMode('waterfall')}
                    className="bg-carbon-800 px-2 py-0.5 font-semibold text-cobalt-400"
                  >
                    LVaR BREAKDOWN
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightMode('optimizer')}
                    className="px-2 py-0.5 text-slate-400 hover:text-slate-200"
                  >
                    MIN-LVaR OPTIMIZER
                  </button>
                </div>
                <div className="flex items-center gap-2 text-[9.5px]">
                  <span className="text-crimson-400">■ CVaR</span>
                  <span className="text-gold-400">■ AMM EXIT</span>
                </div>
              </div>
              <div className="min-h-0 flex-1">
                <LvarWaterfallChart
                  contributions={risk.assetContributions}
                  compactHeader
                />
              </div>
            </div>
          ) : (
            <RebalancePanel
              positions={positions}
              confidence={confidence}
              horizonDays={horizonDays}
              barHours={barHours}
              onSelectMode={setRightMode}
              onApplyOptimalWeights={onApplyOptimalWeights}
            />
          )}
        </div>
      </div>

      {/* Bottom 2-pane tables: Stress Regime Selector + Marginal LVaR Matrix */}
      <div className="grid h-[250px] shrink-0 grid-cols-1 divide-y divide-carbon-700 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        <div className="flex flex-col bg-carbon-900 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-carbon-700 px-3 py-1.5 font-mono text-[10px] tracking-wider text-slate-400">
            <span className="font-semibold text-slate-200">
              STRESS REGIMES (CLICK TO APPLY)
            </span>
            <span>SHOCK + LIQUIDITY</span>
          </div>
          <div className="flex-1 divide-y divide-carbon-700 overflow-y-auto">
            {risk.stressScenarios.map((sc) => {
              const active = activeRegime === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onSelectRegime(sc.id)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left font-mono text-[11px] transition-colors ${
                    active ? 'bg-carbon-800' : 'hover:bg-carbon-850'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 ${
                        active ? 'bg-cobalt-400' : 'bg-carbon-700'
                      }`}
                    />
                    <span
                      className={active ? 'font-semibold text-slate-100' : 'text-slate-300'}
                    >
                      {sc.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 tabular-nums">
                    <span className="text-gold-400">
                      HAIRCUT {formatUsd(sc.haircutUsd, true)}
                    </span>
                    <span className="font-semibold text-crimson-400">
                      -{formatUsd(sc.lvarUsd, true)} ({sc.lvarPct.toFixed(1)}%)
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col bg-carbon-900 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-carbon-700 px-3 py-1.5 font-mono text-[10px] tracking-wider text-slate-400">
            <span className="font-semibold text-slate-200">
              COMPONENT LVaR &amp; EXIT MATRIX
            </span>
            <span>CLICK ROW TO PLAN UNWIND</span>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
              <thead className="sticky top-0 border-b border-carbon-700 bg-carbon-950 text-[10px] text-slate-500">
                <tr>
                  <th className="whitespace-nowrap px-3 py-1.5">ASSET</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right">NOTIONAL</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right">ANN VOL</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right">POOL TVL</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right">GT / HLDR</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right">EXIT BPS</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right">MKT CVaR</th>
                  <th className="whitespace-nowrap px-3 py-1.5 text-right">TOTAL LVaR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-700">
                {risk.assetContributions.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onJumpToOptimalExit(c.id)}
                    className="cursor-pointer hover:bg-carbon-850"
                  >
                    <td className="whitespace-nowrap px-3 py-1.5 font-semibold text-slate-100">
                      {c.symbol}{' '}
                      <span className="text-[10px] font-normal text-slate-500">
                        {c.weightPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right text-slate-200">
                      {formatUsd(c.notionalUsd)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right text-cobalt-400">
                      {c.realizedVolAnnPct.toFixed(1)}%
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right text-slate-400">
                      {c.reserveUsd ? formatUsd(c.reserveUsd, true) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right">
                      {c.gtScore !== null && c.gtScore !== undefined ? (
                        <span
                          className={
                            c.gtScore >= 75
                              ? 'text-mint-400'
                              : c.gtScore >= 50
                                ? 'text-gold-400'
                                : 'text-crimson-400'
                          }
                        >
                          {Math.round(c.gtScore)}
                          {c.holdersCount !== null && c.holdersCount !== undefined
                            ? ` · ${
                                c.holdersCount >= 1_000_000
                                  ? `${(c.holdersCount / 1_000_000).toFixed(1)}M`
                                  : c.holdersCount >= 1_000
                                    ? `${(c.holdersCount / 1_000).toFixed(0)}K`
                                    : c.holdersCount
                              }`
                            : ''}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right text-gold-400">
                      {c.exitHaircutBps.toFixed(1)}
                    </td>
                    <td className="px-2 py-1.5 text-right text-slate-300">
                      {formatUsd(c.componentMarketVarUsd)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-semibold text-crimson-400">
                      {formatUsd(c.componentLvarUsd)} ({c.lvarSharePct.toFixed(1)}%)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
