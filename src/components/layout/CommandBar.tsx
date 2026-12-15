'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import type { CoinGeckoTier } from '@/lib/coingecko/types';
import { PORTFOLIO_PRESETS } from '@/lib/solana/catalog';
import type { ConfidenceLevel, RiskHorizonDays } from '@/lib/quant/tail-risk';
import { StrataLogo } from '@/components/brand/StrataLogo';

const WalletMultiButton = dynamic(
  () =>
    import('@solana/wallet-adapter-react-ui').then((m) => m.WalletMultiButton),
  { ssr: false }
);

export type StrataWorkspaceId = 'risk' | 'correlation' | 'execution' | 'hedge' | 'radar';
export type LookbackWindow = '7d' | '30d' | '90d';

interface CommandBarProps {
  activeTab: StrataWorkspaceId;
  onSelectTab: (tab: StrataWorkspaceId) => void;
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
  lookback: LookbackWindow;
  onChangeLookback: (lb: LookbackWindow) => void;
  confidence: ConfidenceLevel;
  onChangeConfidence: (c: ConfidenceLevel) => void;
  horizonDays: RiskHorizonDays;
  onChangeHorizon: (h: RiskHorizonDays) => void;
  onOpenSpec: () => void;
  onOpenPalette: () => void;
  apiTier: CoinGeckoTier;
}

const TABS: { id: StrataWorkspaceId; code: string; label: string }[] = [
  { id: 'risk', code: '01', label: 'RISK MATRIX' },
  { id: 'correlation', code: '02', label: 'CORRELATION' },
  { id: 'execution', code: '03', label: 'OPTIMAL EXIT' },
  { id: 'hedge', code: '04', label: 'HEDGE & RWA' },
  { id: 'radar', code: '05', label: 'RADAR' },
];

export function CommandBar({
  activeTab,
  onSelectTab,
  activePresetId,
  onSelectPreset,
  lookback,
  onChangeLookback,
  confidence,
  onChangeConfidence,
  horizonDays,
  onChangeHorizon,
  onOpenSpec,
  onOpenPalette,
  apiTier,
}: CommandBarProps) {
  return (
    <header className="flex h-11 w-full shrink-0 items-center justify-between border-b border-carbon-700 bg-carbon-950 px-3">
      <div className="flex h-full items-center gap-4">
        <StrataLogo />

        <nav className="flex h-full items-center" aria-label="Terminal Workspaces">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTab(t.id)}
                className={`relative flex h-full items-center gap-1.5 whitespace-nowrap px-2.5 font-mono text-[11px] tracking-wide transition-colors ${
                  active ? 'text-slate-100' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <span className={active ? 'text-cobalt-400' : 'text-slate-600'}>
                  {t.code}
                </span>
                <span>{t.label}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-cobalt-400" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-1.5">
        <select
          value={activePresetId}
          onChange={(e) => onSelectPreset(e.target.value)}
          aria-label="Portfolio Preset"
          className="h-7 border border-carbon-700 bg-carbon-900 px-2 font-mono text-[11px] text-slate-200 focus:border-cobalt-400 focus:outline-none"
        >
          {PORTFOLIO_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          {activePresetId === 'custom' && <option value="custom">Custom / Wallet</option>}
        </select>

        {/* Lookback window toggle */}
        <div className="hidden h-7 border border-carbon-700 bg-carbon-900 font-mono text-[10.5px] sm:flex">
          {(['7d', '30d', '90d'] as const).map((lb) => (
            <button
              key={lb}
              type="button"
              onClick={() => onChangeLookback(lb)}
              className={`px-1.5 uppercase transition-colors ${
                lookback === lb
                  ? 'bg-carbon-800 text-gold-400'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
              title={`Historical calibration window: ${lb.toUpperCase()}`}
            >
              {lb}
            </button>
          ))}
        </div>

        {/* Confidence toggle */}
        <div className="flex h-7 border border-carbon-700 bg-carbon-900 font-mono text-[10.5px]">
          {([0.95, 0.99] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChangeConfidence(c)}
              className={`px-1.5 transition-colors ${
                confidence === c
                  ? 'bg-carbon-800 text-cobalt-400'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {Math.round(c * 100)}%
            </button>
          ))}
        </div>

        {/* Horizon toggle */}
        <div className="flex h-7 border border-carbon-700 bg-carbon-900 font-mono text-[10.5px]">
          {([1, 7] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => onChangeHorizon(h)}
              className={`px-1.5 transition-colors ${
                horizonDays === h
                  ? 'bg-carbon-800 text-mint-400'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {h}D
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenPalette}
          className="h-7 whitespace-nowrap border border-carbon-700 bg-carbon-900 px-2 font-mono text-[10.5px] text-cobalt-400 hover:border-cobalt-400"
          title="Quick Search & Command Palette (Ctrl+K / Cmd+K)"
        >
          ⌘K
        </button>

        <button
          type="button"
          onClick={onOpenSpec}
          className="h-7 border border-carbon-700 bg-carbon-900 px-2 font-mono text-[10.5px] text-slate-300 hover:border-cobalt-400 hover:text-cobalt-400"
          title="Quantitative Model Formulas & JSON/CSV Export"
        >
          SPEC
        </button>

        <span className="hidden items-center gap-1.5 border border-carbon-700 bg-carbon-900 px-2 py-1 font-mono text-[10px] tracking-wider text-slate-400 xl:flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              apiTier === 'pro'
                ? 'bg-mint-400'
                : apiTier === 'demo'
                  ? 'bg-cobalt-400'
                  : 'bg-gold-400'
            }`}
          />
          {apiTier.toUpperCase()}
        </span>

        <div className="strata-wallet-btn">
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}
