'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import { Check, Copy, ExternalLink, Share2, ShieldCheck } from 'lucide-react';
import type { CoinGeckoTier, DataSourceMeta } from '@/lib/coingecko/types';
import {
  CATALOG_BY_SYMBOL,
  PORTFOLIO_PRESETS,
  type PortfolioHoldingInput,
} from '@/lib/solana/catalog';
import {
  computePortfolioTailRisk,
  type ConfidenceLevel,
  type HydratedPosition,
  type RiskHorizonDays,
  type StressRegimeId,
} from '@/lib/quant/tail-risk';
import {
  CommandBar,
  type LookbackWindow,
  type StrataWorkspaceId,
} from '@/components/layout/CommandBar';
import { TelemetryStrip } from '@/components/layout/TelemetryStrip';
import { HoldingsRail } from '@/components/layout/HoldingsRail';
import { ModelSpecDrawer } from '@/components/layout/ModelSpecDrawer';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { RiskMatrixView } from '@/components/workspaces/RiskMatrixView';
import { CorrelationView } from '@/components/workspaces/CorrelationView';
import { OptimalExitView } from '@/components/workspaces/OptimalExitView';
import { HedgeRwaView } from '@/components/workspaces/HedgeRwaView';
import { LiquidityRadarView } from '@/components/workspaces/LiquidityRadarView';

const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

export function StrataWorkbench() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [activeTab, setActiveTab] = useState<StrataWorkspaceId>('risk');
  const [activePresetId, setActivePresetId] = useState<string>(PORTFOLIO_PRESETS[0].id);
  const [lookback, setLookback] = useState<LookbackWindow>('7d');
  const [barHours, setBarHours] = useState<number>(1);
  const [holdings, setHoldings] = useState<PortfolioHoldingInput[]>(
    PORTFOLIO_PRESETS[0].holdings
  );
  const [positions, setPositions] = useState<HydratedPosition[]>([]);
  const [hedgeSeries, setHedgeSeries] = useState<Record<'SOL' | 'BTC' | 'ETH', number[]>>({
    SOL: [],
    BTC: [],
    ETH: [],
  });
  const [meta, setMeta] = useState<DataSourceMeta | null>(null);
  const [apiTier, setApiTier] = useState<CoinGeckoTier>('public');
  const [loading, setLoading] = useState(true);

  const [confidence, setConfidence] = useState<ConfidenceLevel>(0.99);
  const [horizonDays, setHorizonDays] = useState<RiskHorizonDays>(1);
  const [activeRegime, setActiveRegime] = useState<StressRegimeId>('baseline');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [copiedAction, setCopiedAction] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const [specOpen, setSpecOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [attesting, setAttesting] = useState(false);
  const [attestTx, setAttestTx] = useState<string | null>(null);
  const [attestMsg, setAttestMsg] = useState<string | null>(null);

  const hydrate = useCallback(
    async (nextHoldings: PortfolioHoldingInput[], nextLookback: LookbackWindow) => {
      setLoading(true);
      try {
        const res = await fetch('/api/portfolio/snapshot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ holdings: nextHoldings, lookback: nextLookback }),
        });
        const json = (await res.json()) as {
          data?: {
            barHours?: number;
            positions: HydratedPosition[];
            hedgeSeries: Record<'SOL' | 'BTC' | 'ETH', number[]>;
          };
          meta?: DataSourceMeta;
        };
        if (json.data) {
          setPositions(json.data.positions);
          setHedgeSeries(json.data.hedgeSeries);
          setBarHours(json.data.barHours ?? (nextLookback === '7d' ? 1 : 24));
          setMeta(json.meta ?? null);
          if (json.meta?.tier) setApiTier(json.meta.tier);
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hParam = params.get('h');
    const cParam = params.get('c');
    const dParam = params.get('d');
    const lbParam = params.get('lb');

    if (cParam === '95') setConfidence(0.95);
    if (cParam === '99') setConfidence(0.99);
    if (dParam === '7') setHorizonDays(7);
    if (dParam === '1') setHorizonDays(1);
    if (lbParam === '7d' || lbParam === '30d' || lbParam === '90d') {
      setLookback(lbParam);
    }

    if (hParam) {
      const parsedHoldings: PortfolioHoldingInput[] = [];
      for (const pair of hParam.split(',')) {
        const [symRaw, amtRaw] = pair.split(':');
        const sym = symRaw?.trim().toUpperCase();
        const amt = Number(amtRaw);
        const cat = sym ? CATALOG_BY_SYMBOL.get(sym) : undefined;
        if (cat && Number.isFinite(amt) && amt > 0) {
          parsedHoldings.push({
            id: cat.symbol.toLowerCase(),
            symbol: cat.symbol,
            name: cat.name,
            coingeckoId: cat.coingeckoId,
            mintAddress: cat.mintAddress,
            poolAddress: cat.poolAddress,
            decimals: cat.decimals,
            assetClass: cat.assetClass,
            notionalUsd: amt,
          });
        }
      }
      if (parsedHoldings.length > 0) {
        setActivePresetId('custom');
        setHoldings(parsedHoldings);
      }
    }
  }, []);

  useEffect(() => {
    void hydrate(holdings, lookback);
  }, [holdings, lookback, hydrate]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        setSpecOpen(false);
        setPaletteOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '1') setActiveTab('risk');
      if (e.key === '2') setActiveTab('correlation');
      if (e.key === '3') setActiveTab('execution');
      if (e.key === '4') setActiveTab('hedge');
      if (e.key === '5') setActiveTab('radar');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const riskSummary = useMemo(
    () =>
      computePortfolioTailRisk(
        positions,
        confidence,
        horizonDays,
        activeRegime,
        barHours
      ),
    [positions, confidence, horizonDays, activeRegime, barHours]
  );

  const handleSelectPreset = (presetId: string) => {
    const found = PORTFOLIO_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(found.id);
    setHoldings(found.holdings);
    setSelectedAssetId(null);
  };

  const handleUpdateNotional = (id: string, notionalUsd: number) => {
    setActivePresetId('custom');
    setHoldings((prev) =>
      prev.map((h) => (h.id === id ? { ...h, notionalUsd } : h))
    );
  };

  const handleRemoveHolding = (id: string) => {
    setActivePresetId('custom');
    setHoldings((prev) => prev.filter((h) => h.id !== id));
  };

  const handleAddHolding = (item: PortfolioHoldingInput, jumpToExit = false) => {
    setActivePresetId('custom');
    setHoldings((prev) => {
      const exists = prev.some((h) => h.mintAddress === item.mintAddress && item.mintAddress);
      if (exists) return prev;
      return [...prev, item];
    });
    setSelectedAssetId(item.id);
    if (jumpToExit) setActiveTab('execution');
  };

  const handleLoadWalletHoldings = (next: PortfolioHoldingInput[]) => {
    setActivePresetId('custom');
    setHoldings(next);
    setSelectedAssetId(next[0]?.id ?? null);
  };

  const handleApplyOptimalWeights = (targets: Record<string, number>) => {
    setActivePresetId('custom');
    setHoldings((prev) =>
      prev.map((h) => (targets[h.id] !== undefined ? { ...h, notionalUsd: targets[h.id] } : h))
    );
  };

  const handleCopyAction = async () => {
    const targetPool =
      positions.find((p) => p.id === selectedAssetId && p.poolAddress)?.poolAddress ||
      positions.find((p) => p.poolAddress)?.poolAddress ||
      '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2';
    const url = `${window.location.origin}/api/actions/risk?address=${encodeURIComponent(
      targetPool
    )}&notional=50000`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedAction(true);
      setTimeout(() => setCopiedAction(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyShareUrl = async () => {
    const encodedHoldings = holdings
      .filter((h) => h.notionalUsd > 0)
      .map((h) => `${h.symbol}:${Math.round(h.notionalUsd)}`)
      .join(',');
    const params = new URLSearchParams({
      h: encodedHoldings,
      c: String(Math.round(confidence * 100)),
      d: String(horizonDays),
      lb: lookback,
    });
    const shareUrl = `${window.location.origin}/?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareUrl(true);
      setTimeout(() => setCopiedShareUrl(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleAttestOnchain = async () => {
    if (!publicKey) {
      setAttestMsg('CONNECT WALLET FIRST');
      setTimeout(() => setAttestMsg(null), 2500);
      return;
    }
    setAttesting(true);
    setAttestMsg(null);
    try {
      const digestInput = JSON.stringify({
        ts: new Date().toISOString().slice(0, 16),
        mark: Math.round(riskSummary.markValueUsd),
        lvar: Math.round(riskSummary.lvarUsd),
        cvar: Math.round(riskSummary.expectedShortfallUsd),
        lookback,
      });
      const encoded = new TextEncoder().encode(digestInput);
      const digestBuf = new ArrayBuffer(encoded.byteLength);
      new Uint8Array(digestBuf).set(encoded);
      const hashBuf = await crypto.subtle.digest('SHA-256', digestBuf);
      const hashHex = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 24);

      const memoText = `STRATA:LVAR=${Math.round(riskSummary.lvarUsd)}|MARK=${Math.round(
        riskSummary.markValueUsd
      )}|CONF=${Math.round(confidence * 100)}%|SHA=${hashHex}`;

      const ix = new TransactionInstruction({
        keys: [{ pubkey: publicKey, isSigner: true, isWritable: true }],
        programId: MEMO_PROGRAM_ID,
        data: Buffer.from(memoText, 'utf8'),
      });
      const tx = new Transaction().add(ix);
      const sig = await sendTransaction(tx, connection);
      setAttestTx(sig);
    } catch {
      setAttestMsg('ATTESTATION CANCELLED');
      setTimeout(() => setAttestMsg(null), 2500);
    } finally {
      setAttesting(false);
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-carbon-950 text-slate-100">
      <CommandBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activePresetId={activePresetId}
        onSelectPreset={handleSelectPreset}
        lookback={lookback}
        onChangeLookback={setLookback}
        confidence={confidence}
        onChangeConfidence={setConfidence}
        horizonDays={horizonDays}
        onChangeHorizon={setHorizonDays}
        onOpenSpec={() => setSpecOpen(true)}
        onOpenPalette={() => setPaletteOpen(true)}
        apiTier={apiTier}
      />

      <TelemetryStrip
        risk={riskSummary}
        confidence={confidence}
        horizonDays={horizonDays}
        loading={loading}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <HoldingsRail
          holdings={holdings}
          positions={positions}
          selectedAssetId={selectedAssetId}
          onSelectAsset={setSelectedAssetId}
          onUpdateNotional={handleUpdateNotional}
          onRemoveHolding={handleRemoveHolding}
          onAddHolding={(item) => handleAddHolding(item, false)}
          onLoadWalletHoldings={handleLoadWalletHoldings}
          loading={loading}
        />

        <main className="min-w-0 flex-1 overflow-hidden">
          {activeTab === 'risk' && (
            <RiskMatrixView
              risk={riskSummary}
              positions={positions}
              confidence={confidence}
              horizonDays={horizonDays}
              barHours={barHours}
              activeRegime={activeRegime}
              onSelectRegime={setActiveRegime}
              onJumpToOptimalExit={(assetId) => {
                setSelectedAssetId(assetId);
                setActiveTab('execution');
              }}
              onApplyOptimalWeights={handleApplyOptimalWeights}
            />
          )}

          {activeTab === 'correlation' && (
            <CorrelationView positions={positions} barHours={barHours} />
          )}

          {activeTab === 'execution' && (
            <OptimalExitView
              positions={positions}
              selectedAssetId={selectedAssetId}
              onSelectAsset={setSelectedAssetId}
              barHours={barHours}
            />
          )}

          {activeTab === 'hedge' && (
            <HedgeRwaView
              risk={riskSummary}
              hedgeSeriesByAsset={hedgeSeries}
            />
          )}

          {activeTab === 'radar' && (
            <LiquidityRadarView onAddToPortfolio={handleAddHolding} />
          )}
        </main>
      </div>

      {/* Bottom 28px Attribution & Onchain Attestation Bar */}
      <footer className="flex h-7 w-full shrink-0 items-center justify-between border-t border-carbon-700 bg-carbon-950 px-3 font-mono text-[10.5px] text-slate-400">
        <div className="flex items-center gap-4">
          <span>
            Market data provided by{' '}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mint-400 hover:underline"
            >
              CoinGecko
            </a>
          </span>
          <span className="text-carbon-700">|</span>
          <span>
            Onchain DEX data powered by{' '}
            <a
              href="https://www.geckoterminal.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-cobalt-400 hover:underline"
            >
              GeckoTerminal
            </a>
          </span>
          {meta?.rateLimited && (
            <span className="text-gold-400">
              · RATE-LIMIT FALLBACK (CACHED SNAPSHOT)
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          {attestTx ? (
            <a
              href={`https://solscan.io/tx/${attestTx}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-mint-400 hover:underline"
            >
              <ShieldCheck className="h-3 w-3" />
              <span>ATTESTED ON SOLANA</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() => void handleAttestOnchain()}
              disabled={attesting}
              className="flex items-center gap-1 text-slate-400 hover:text-mint-400"
              title="Sign a SHA-256 LVaR risk snapshot attestation via Solana SPL Memo"
            >
              <ShieldCheck className="h-3 w-3" />
              <span>
                {attesting ? 'SIGNING...' : attestMsg ?? 'ATTEST ONCHAIN'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyShareUrl}
            className="flex items-center gap-1 text-slate-400 hover:text-gold-400"
            title="Copy reproducible portfolio risk snapshot URL"
          >
            {copiedShareUrl ? (
              <>
                <Check className="h-3 w-3 text-mint-400" />
                <span className="text-mint-400">LINK COPIED</span>
              </>
            ) : (
              <>
                <Share2 className="h-3 w-3" />
                <span>SHARE URL</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyAction}
            className="flex items-center gap-1 text-slate-400 hover:text-cobalt-400"
          >
            {copiedAction ? (
              <>
                <Check className="h-3 w-3 text-mint-400" />
                <span className="text-mint-400">ACTION URL COPIED</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>SOLANA ACTION</span>
              </>
            )}
          </button>
        </div>
      </footer>

      <ModelSpecDrawer
        open={specOpen}
        onClose={() => setSpecOpen(false)}
        risk={riskSummary}
        lookback={lookback}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelectTab={setActiveTab}
        onSelectPreset={handleSelectPreset}
        onChangeLookback={setLookback}
        onAddHolding={handleAddHolding}
      />
    </div>
  );
}
