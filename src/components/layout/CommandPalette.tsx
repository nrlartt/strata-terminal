'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Plus, Search, X } from 'lucide-react';
import type { PoolRecord } from '@/lib/coingecko/types';
import { PORTFOLIO_PRESETS, type PortfolioHoldingInput } from '@/lib/solana/catalog';
import { formatUsd } from '@/lib/format';
import type { LookbackWindow, StrataWorkspaceId } from '@/components/layout/CommandBar';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTab: (tab: StrataWorkspaceId) => void;
  onSelectPreset: (id: string) => void;
  onChangeLookback: (lb: LookbackWindow) => void;
  onAddHolding: (item: PortfolioHoldingInput, jumpToExit?: boolean) => void;
}

interface PaletteCommand {
  id: string;
  group: string;
  label: string;
  hint: string;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onSelectTab,
  onSelectPreset,
  onChangeLookback,
  onAddHolding,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [poolResults, setPoolResults] = useState<PoolRecord[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setPoolResults([]);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setPoolResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      fetch(`/api/pools/search?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json())
        .then((json: { data?: PoolRecord[] }) => {
          if (!cancelled && Array.isArray(json.data)) {
            setPoolResults(json.data.slice(0, 6));
          }
        })
        .catch(() => {
          if (!cancelled) setPoolResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const base: PaletteCommand[] = [
      {
        id: 'tab-risk',
        group: 'WORKSPACE',
        label: '01 · Risk Matrix (CF-VaR, Kupiec Backtest, Monte Carlo)',
        hint: 'KEY 1',
        run: () => onSelectTab('risk'),
      },
      {
        id: 'tab-corr',
        group: 'WORKSPACE',
        label: '02 · Correlation Contagion & Drawdown',
        hint: 'KEY 2',
        run: () => onSelectTab('correlation'),
      },
      {
        id: 'tab-exit',
        group: 'WORKSPACE',
        label: '03 · Almgren-Chriss Optimal Exit & Cross-DEX Split',
        hint: 'KEY 3',
        run: () => onSelectTab('execution'),
      },
      {
        id: 'tab-hedge',
        group: 'WORKSPACE',
        label: '04 · Perp Tail-Hedge & Solana RWA Dislocation',
        hint: 'KEY 4',
        run: () => onSelectTab('hedge'),
      },
      {
        id: 'tab-radar',
        group: 'WORKSPACE',
        label: '05 · CoinGecko Pro Liquidity Radar',
        hint: 'KEY 5',
        run: () => onSelectTab('radar'),
      },
      ...PORTFOLIO_PRESETS.map((p) => ({
        id: `preset-${p.id}`,
        group: 'PRESET',
        label: `Load Preset: ${p.label}`,
        hint: `${p.holdings.length} ASSETS`,
        run: () => onSelectPreset(p.id),
      })),
      {
        id: 'lb-7d',
        group: 'LOOKBACK',
        label: 'Calibrate Returns: 7D Hourly Window (168 Bars)',
        hint: '7D',
        run: () => onChangeLookback('7d'),
      },
      {
        id: 'lb-30d',
        group: 'LOOKBACK',
        label: 'Calibrate Returns: 30D Daily Window',
        hint: '30D',
        run: () => onChangeLookback('30d'),
      },
      {
        id: 'lb-90d',
        group: 'LOOKBACK',
        label: 'Calibrate Returns: 90D Daily Window',
        hint: '90D',
        run: () => onChangeLookback('90d'),
      },
    ];

    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        c.hint.toLowerCase().includes(q)
    );
  }, [query, onSelectTab, onSelectPreset, onChangeLookback]);

  if (!open) return null;

  const addFromPool = (pool: PoolRecord, jumpToExit: boolean) => {
    onAddHolding(
      {
        id: `${pool.baseSymbol.toLowerCase()}-${pool.address.slice(0, 6)}`,
        symbol: pool.baseSymbol,
        name: pool.baseName || pool.baseSymbol,
        coingeckoId: pool.coingeckoCoinId,
        mintAddress: pool.baseTokenAddress,
        poolAddress: pool.address,
        assetClass: 'crypto',
        notionalUsd: 50_000,
      },
      jumpToExit
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-20"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-2xl flex-col border border-carbon-700 bg-carbon-950 font-mono shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-carbon-700 px-3 py-2.5">
          <Search className="h-4 w-4 text-cobalt-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="SEARCH SOLANA POOLS, ASSETS, PRESETS, OR COMMANDS..."
            className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="border border-carbon-700 bg-carbon-900 p-1 text-slate-400 hover:text-slate-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[420px] divide-y divide-carbon-700 overflow-y-auto">
          {query.trim().length >= 2 && (
            <div>
              <div className="flex items-center justify-between bg-carbon-900 px-3 py-1 text-[10px] text-slate-400">
                <span>LIVE SOLANA POOL SEARCH</span>
                <span>{searching ? 'QUERYING COINGECKO...' : `${poolResults.length} MATCHES`}</span>
              </div>
              {poolResults.map((pool) => (
                <div
                  key={pool.address}
                  className="flex items-center justify-between border-t border-carbon-800 px-3 py-2 text-[11px] hover:bg-carbon-900"
                >
                  <div>
                    <div className="font-semibold text-slate-100">
                      {pool.baseSymbol}/{pool.quoteSymbol}{' '}
                      <span className="font-normal text-slate-500">· {pool.dexName}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      TVL {formatUsd(pool.reserveUsd, true)} · 24H VOL {formatUsd(pool.volumeUsd.h24, true)} · FEE {pool.poolFeePct}%
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => addFromPool(pool, false)}
                      className="flex items-center gap-1 border border-carbon-700 bg-carbon-900 px-2 py-1 text-[10px] text-mint-400 hover:border-mint-400"
                    >
                      <Plus className="h-3 w-3" />
                      ADD $50K
                    </button>
                    <button
                      type="button"
                      onClick={() => addFromPool(pool, true)}
                      className="flex items-center gap-1 border border-carbon-700 bg-carbon-900 px-2 py-1 text-[10px] text-cobalt-400 hover:border-cobalt-400"
                    >
                      EXIT SOLVER
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <div className="bg-carbon-900 px-3 py-1 text-[10px] text-slate-500">
              TERMINAL COMMANDS
            </div>
            {commands.map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                onClick={() => {
                  cmd.run();
                  onClose();
                }}
                className="flex w-full items-center justify-between border-t border-carbon-800 px-3 py-2 text-left text-[11px] hover:bg-carbon-900"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-20 text-[9.5px] text-cobalt-400">{cmd.group}</span>
                  <span className="text-slate-200">{cmd.label}</span>
                </div>
                <span className="border border-carbon-700 bg-carbon-900 px-1.5 py-0.5 text-[9.5px] text-slate-400">
                  {cmd.hint}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
