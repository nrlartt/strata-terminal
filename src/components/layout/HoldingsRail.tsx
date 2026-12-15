'use client';

import React, { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Plus, RefreshCw, Trash2, Wallet } from 'lucide-react';
import type { PoolRecord } from '@/lib/coingecko/types';
import {
  SOLANA_ASSET_CATALOG,
  type PortfolioHoldingInput,
} from '@/lib/solana/catalog';
import type { HydratedPosition } from '@/lib/quant/tail-risk';
import { formatUsd } from '@/lib/format';

interface HoldingsRailProps {
  holdings: PortfolioHoldingInput[];
  positions: HydratedPosition[];
  selectedAssetId: string | null;
  onSelectAsset: (id: string) => void;
  onUpdateNotional: (id: string, notionalUsd: number) => void;
  onRemoveHolding: (id: string) => void;
  onAddHolding: (item: PortfolioHoldingInput) => void;
  onLoadWalletHoldings: (holdings: PortfolioHoldingInput[], walletAddr: string) => void;
  loading: boolean;
}

export function HoldingsRail({
  holdings,
  positions,
  selectedAssetId,
  onSelectAsset,
  onUpdateNotional,
  onRemoveHolding,
  onAddHolding,
  onLoadWalletHoldings,
  loading,
}: HoldingsRailProps) {
  const { publicKey } = useWallet();
  const [walletInput, setWalletInput] = useState('');
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [poolResults, setPoolResults] = useState<PoolRecord[]>([]);
  const [searching, setSearching] = useState(false);

  const totalValue = holdings.reduce((a, h) => a + Math.max(0, h.notionalUsd), 0);
  const posById = new Map(positions.map((p) => [p.id, p]));

  useEffect(() => {
    if (!adding) return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setPoolResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/pools/search?q=${encodeURIComponent(q)}`);
        const json = (await res.json()) as { data?: PoolRecord[] };
        setPoolResults(json.data ?? []);
      } catch {
        setPoolResults([]);
      } finally {
        setSearching(false);
      }
    }, 320);
    return () => clearTimeout(t);
  }, [adding, searchQuery]);

  const handleLoadWallet = async (addr: string) => {
    const clean = addr.trim();
    if (!clean) return;
    setWalletBusy(true);
    setWalletError(null);
    try {
      const res = await fetch(`/api/solana/wallet?address=${encodeURIComponent(clean)}`);
      const json = (await res.json()) as {
        error?: string;
        data?: { holdings: PortfolioHoldingInput[] };
      };
      if (!res.ok || json.error) {
        setWalletError(json.error ?? 'RPC error');
      } else if (json.data?.holdings.length) {
        onLoadWalletHoldings(json.data.holdings, clean);
      } else {
        setWalletError('No valued SPL/SOL positions');
      }
    } catch {
      setWalletError('Solana RPC unreachable');
    } finally {
      setWalletBusy(false);
    }
  };

  return (
    <aside className="flex h-full w-[290px] shrink-0 flex-col border-r border-carbon-700 bg-carbon-900">
      {/* Live Solana Wallet RPC Loader */}
      <div className="border-b border-carbon-700 p-2.5">
        <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] tracking-wider text-slate-400">
          <span>ONCHAIN WALLET / VAULT</span>
          {publicKey && (
            <button
              type="button"
              onClick={() => {
                const addr = publicKey.toBase58();
                setWalletInput(addr);
                void handleLoadWallet(addr);
              }}
              className="flex items-center gap-1 text-mint-400 hover:underline"
            >
              <Wallet className="h-3 w-3" />
              <span>SYNC CONNECTED</span>
            </button>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLoadWallet(walletInput);
          }}
          className="flex gap-1"
        >
          <input
            type="text"
            value={walletInput}
            onChange={(e) => setWalletInput(e.target.value)}
            placeholder="Solana wallet pubkey..."
            className="w-full border border-carbon-700 bg-carbon-950 px-2 py-1 font-mono text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-cobalt-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={walletBusy}
            className="border border-carbon-700 bg-carbon-800 px-2 py-1 font-mono text-[10px] text-slate-200 hover:border-cobalt-400 disabled:opacity-50"
          >
            {walletBusy ? '...' : 'LOAD'}
          </button>
        </form>
        {walletError && (
          <div className="mt-1 font-mono text-[10px] text-crimson-400">
            {walletError}
          </div>
        )}
      </div>

      {/* Holdings Header */}
      <div className="flex items-center justify-between border-b border-carbon-700 px-2.5 py-1.5 font-mono text-[10px] tracking-wider text-slate-400">
        <span className="flex items-center gap-1.5">
          <span>HOLDINGS ({holdings.length})</span>
          {loading && <RefreshCw className="h-3 w-3 animate-spin text-cobalt-400" />}
        </span>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="flex items-center gap-1 border border-carbon-700 bg-carbon-950 px-1.5 py-0.5 text-[10px] text-cobalt-400 hover:border-cobalt-400"
        >
          <Plus className="h-3 w-3" />
          <span>ADD</span>
        </button>
      </div>

      {/* Inline Add Asset Drawer */}
      {adding && (
        <div className="border-b border-carbon-700 bg-carbon-950 p-2">
          <input
            autoFocus
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Solana token / pool..."
            className="w-full border border-carbon-700 bg-carbon-900 px-2 py-1 font-mono text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-cobalt-400 focus:outline-none"
          />
          <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
            {searchQuery.trim().length < 2 ? (
              SOLANA_ASSET_CATALOG.filter(
                (c) => !holdings.some((h) => h.symbol === c.symbol)
              )
                .slice(0, 6)
                .map((c) => (
                  <button
                    key={c.symbol}
                    type="button"
                    onClick={() => {
                      onAddHolding({
                        id: `${c.symbol.toLowerCase()}-${Date.now().toString().slice(-4)}`,
                        symbol: c.symbol,
                        name: c.name,
                        coingeckoId: c.coingeckoId,
                        mintAddress: c.mintAddress,
                        poolAddress: c.poolAddress,
                        assetClass: c.assetClass,
                        notionalUsd: 25_000,
                      });
                      setAdding(false);
                      setSearchQuery('');
                    }}
                    className="flex w-full items-center justify-between px-1.5 py-1 text-left font-mono text-[11px] hover:bg-carbon-800"
                  >
                    <span className="text-slate-200">{c.symbol}</span>
                    <span className="text-[10px] uppercase text-slate-500">
                      {c.assetClass}
                    </span>
                  </button>
                ))
            ) : searching ? (
              <div className="py-2 text-center font-mono text-[10px] text-slate-500">
                QUERYING COINGECKO...
              </div>
            ) : (
              poolResults.slice(0, 6).map((p) => (
                <button
                  key={p.address}
                  type="button"
                  onClick={() => {
                    onAddHolding({
                      id: `${p.baseSymbol.toLowerCase()}-${p.address.slice(0, 4)}`,
                      symbol: p.baseSymbol,
                      name: p.baseName,
                      coingeckoId: p.coingeckoCoinId,
                      mintAddress: p.baseTokenAddress,
                      poolAddress: p.address,
                      assetClass: 'crypto',
                      notionalUsd: 25_000,
                    });
                    setAdding(false);
                    setSearchQuery('');
                  }}
                  className="flex w-full items-center justify-between px-1.5 py-1 text-left font-mono text-[11px] hover:bg-carbon-800"
                >
                  <span className="text-slate-200">{p.name}</span>
                  <span className="text-[10px] text-slate-500">
                    {formatUsd(p.reserveUsd, true)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Holdings List */}
      <div className="flex-1 divide-y divide-carbon-700 overflow-y-auto">
        {holdings.map((h) => {
          const pos = posById.get(h.id);
          const wt = totalValue > 0 ? (h.notionalUsd / totalValue) * 100 : 0;
          const active = selectedAssetId === h.id;

          return (
            <div
              key={h.id}
              onClick={() => onSelectAsset(h.id)}
              className={`cursor-pointer px-2.5 py-2 transition-colors ${
                active ? 'bg-carbon-800' : 'hover:bg-carbon-850'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-semibold text-slate-100">
                    {h.symbol}
                  </span>
                  <span
                    className={`px-1 py-0.2 font-mono text-[9px] uppercase ${
                      h.assetClass === 'rwa'
                        ? 'bg-cobalt-400/15 text-cobalt-400'
                        : h.assetClass === 'stable'
                          ? 'bg-mint-400/15 text-mint-400'
                          : 'bg-carbon-700 text-slate-400'
                    }`}
                  >
                    {h.assetClass}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] tabular-nums text-slate-400">
                    {wt.toFixed(1)}%
                  </span>
                  {holdings.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveHolding(h.id);
                      }}
                      className="text-slate-600 hover:text-crimson-400"
                      title="Remove holding"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-2">
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={h.notionalUsd}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    onUpdateNotional(h.id, Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-28 border border-carbon-700 bg-carbon-950 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-slate-100 focus:border-cobalt-400 focus:outline-none"
                />
                <div className="text-right font-mono text-[10px] tabular-nums text-slate-400">
                  {pos?.reserveUsd
                    ? `TVL ${formatUsd(pos.reserveUsd, true)}`
                    : pos?.spotPriceUsd
                      ? formatUsd(pos.spotPriceUsd)
                      : '—'}
                </div>
              </div>

              {/* Weight fill bar */}
              <div className="mt-1.5 h-[2px] w-full bg-carbon-950">
                <div
                  className="h-full bg-cobalt-400"
                  style={{ width: `${Math.min(100, wt)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
