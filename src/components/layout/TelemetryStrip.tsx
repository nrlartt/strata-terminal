'use client';

import React from 'react';
import type { ConfidenceLevel, RiskHorizonDays, TailRiskSummary } from '@/lib/quant/tail-risk';
import { formatUsd } from '@/lib/format';

interface TelemetryStripProps {
  risk: TailRiskSummary;
  confidence: ConfidenceLevel;
  horizonDays: RiskHorizonDays;
  loading: boolean;
}

export function TelemetryStrip({
  risk,
  confidence,
  horizonDays,
  loading,
}: TelemetryStripProps) {
  const confLabel = `${Math.round(confidence * 100)}% ${horizonDays}D`;
  const syncing = loading && risk.markValueUsd === 0;

  const cells = [
    {
      label: 'MARK PORTFOLIO',
      value: syncing ? 'SYNCING...' : formatUsd(risk.markValueUsd),
      sub: `${risk.assetContributions.length} POSITIONS`,
      tone: 'text-slate-100',
    },
    {
      label: 'REALIZABLE EXIT',
      value: syncing ? '—' : formatUsd(risk.realizableExitUsd),
      sub: `-${risk.totalExitHaircutBps.toFixed(1)} BPS AMM COST`,
      tone: 'text-mint-400',
    },
    {
      label: `CORNISH-FISHER VaR (${confLabel})`,
      value: syncing ? '—' : `-${formatUsd(risk.cornishFisherVarUsd)}`,
      sub: `${risk.tailMultiplier.toFixed(2)}X GAUSSIAN`,
      tone: 'text-gold-400',
    },
    {
      label: `EXPECTED SHORTFALL (${confLabel})`,
      value: syncing ? '—' : `-${formatUsd(risk.expectedShortfallUsd)}`,
      sub: `-${risk.expectedShortfallPct.toFixed(2)}% TAIL MEAN`,
      tone: 'text-crimson-400',
    },
    {
      label: 'LIQUIDITY-ADJ LVaR',
      value: syncing ? '—' : `-${formatUsd(risk.lvarUsd)}`,
      sub: `-${risk.lvarPct.toFixed(2)}% TOTAL AT RISK`,
      tone: 'text-crimson-400',
    },
    {
      label: 'ANN VOL / SKEW / KURT',
      value: syncing ? '—' : `${risk.annualizedVolPct.toFixed(1)}%`,
      sub: `S ${risk.skewness.toFixed(2)} · K +${risk.excessKurtosis.toFixed(1)}`,
      tone: 'text-cobalt-400',
    },
  ];

  return (
    <section
      aria-label="Portfolio Risk Telemetry"
      className="grid w-full shrink-0 grid-cols-2 border-b border-carbon-700 bg-carbon-900 md:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-carbon-700"
    >
      {cells.map((c) => (
        <div key={c.label} className="px-3 py-1.5">
          <div className="font-mono text-[9.5px] tracking-wider text-slate-500">
            {c.label}
          </div>
          <div className={`font-mono text-[14px] font-semibold tabular-nums ${c.tone}`}>
            {c.value}
          </div>
          <div className="font-mono text-[9.5px] tabular-nums text-slate-500">
            {c.sub}
          </div>
        </div>
      ))}
    </section>
  );
}
