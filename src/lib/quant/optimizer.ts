import {
  computePortfolioTailRisk,
  type ConfidenceLevel,
  type HydratedPosition,
  type RiskHorizonDays,
} from './tail-risk';

export interface RebalanceTicket {
  id: string;
  symbol: string;
  currentUsd: number;
  targetUsd: number;
  deltaUsd: number;
  action: 'BUY' | 'SELL' | 'HOLD';
  currentWeightPct: number;
  targetWeightPct: number;
}

export interface MinLvarOptimizationResult {
  currentLvarUsd: number;
  optimizedLvarUsd: number;
  lvarSavingsUsd: number;
  lvarSavingsPct: number;
  currentHaircutUsd: number;
  optimizedHaircutUsd: number;
  haircutSavingsUsd: number;
  tickets: RebalanceTicket[];
}

export function optimizeMinLvarPortfolio(
  positions: HydratedPosition[],
  confidence: ConfidenceLevel,
  horizonDays: RiskHorizonDays,
  barHours = 1
): MinLvarOptimizationResult {
  const markValueUsd = positions.reduce((a, p) => a + Math.max(0, p.notionalUsd), 0);
  if (markValueUsd <= 0 || positions.length === 0) {
    return {
      currentLvarUsd: 0,
      optimizedLvarUsd: 0,
      lvarSavingsUsd: 0,
      lvarSavingsPct: 0,
      currentHaircutUsd: 0,
      optimizedHaircutUsd: 0,
      haircutSavingsUsd: 0,
      tickets: [],
    };
  }

  const baseline = computePortfolioTailRisk(
    positions,
    confidence,
    horizonDays,
    'baseline',
    barHours
  );

  const volatiles = positions.filter((p) => p.assetClass !== 'stable');
  if (volatiles.length === 0) {
    return {
      currentLvarUsd: baseline.lvarUsd,
      optimizedLvarUsd: baseline.lvarUsd,
      lvarSavingsUsd: 0,
      lvarSavingsPct: 0,
      currentHaircutUsd: baseline.totalExitHaircutUsd,
      optimizedHaircutUsd: baseline.totalExitHaircutUsd,
      haircutSavingsUsd: 0,
      tickets: positions.map((p) => ({
        id: p.id,
        symbol: p.symbol,
        currentUsd: p.notionalUsd,
        targetUsd: p.notionalUsd,
        deltaUsd: 0,
        action: 'HOLD',
        currentWeightPct: (p.notionalUsd / markValueUsd) * 100,
        targetWeightPct: (p.notionalUsd / markValueUsd) * 100,
      })),
    };
  }

  // Coordinate-descent risk parity + liquidity rebalance:
  // Reallocates incremental chunks (3% of portfolio per step, up to 6 steps)
  // from the highest marginal-LVaR-per-dollar holding into the lowest marginal-LVaR holding.
  let bestPositions = positions.map((p) => ({ ...p }));
  let bestSummary = baseline;

  const stepUsd = markValueUsd * 0.03;
  const maxStableUsd = markValueUsd * 0.35;
  const minVolatileFloor = markValueUsd * 0.04;

  for (let iter = 0; iter < 6; iter++) {
    const byId = new Map(bestSummary.assetContributions.map((c) => [c.id, c]));

    let donor: HydratedPosition | null = null;
    let maxMarginalPerDollar = -1;
    for (const p of bestPositions) {
      if (p.assetClass === 'stable' || p.notionalUsd <= minVolatileFloor + stepUsd) continue;
      const contrib = byId.get(p.id);
      const lvarPerDollar = p.notionalUsd > 0 && contrib ? contrib.componentLvarUsd / p.notionalUsd : 0;
      if (lvarPerDollar > maxMarginalPerDollar) {
        maxMarginalPerDollar = lvarPerDollar;
        donor = p;
      }
    }

    let receiver: HydratedPosition | null = null;
    let minMarginalPerDollar = Infinity;
    for (const p of bestPositions) {
      if (donor && p.id === donor.id) continue;
      if (p.assetClass === 'stable' && p.notionalUsd + stepUsd > maxStableUsd) continue;
      if (p.notionalUsd + stepUsd > markValueUsd * 0.38) continue;
      const contrib = byId.get(p.id);
      const lvarPerDollar = p.notionalUsd > 0 && contrib ? contrib.componentLvarUsd / p.notionalUsd : 0;
      if (lvarPerDollar < minMarginalPerDollar) {
        minMarginalPerDollar = lvarPerDollar;
        receiver = p;
      }
    }

    if (!donor || !receiver || maxMarginalPerDollar <= minMarginalPerDollar) break;

    const candidatePositions = bestPositions.map((p) => {
      if (p.id === donor!.id) return { ...p, notionalUsd: p.notionalUsd - stepUsd };
      if (p.id === receiver!.id) return { ...p, notionalUsd: p.notionalUsd + stepUsd };
      return p;
    });

    const candidateSummary = computePortfolioTailRisk(
      candidatePositions,
      confidence,
      horizonDays,
      'baseline',
      barHours
    );

    if (candidateSummary.lvarUsd < bestSummary.lvarUsd - 50) {
      bestPositions = candidatePositions;
      bestSummary = candidateSummary;
    } else {
      break;
    }
  }

  const tickets: RebalanceTicket[] = positions.map((p, idx) => {
    const targetUsd = Number((bestPositions[idx]?.notionalUsd ?? p.notionalUsd).toFixed(2));
    const deltaUsd = targetUsd - p.notionalUsd;
    const action: 'BUY' | 'SELL' | 'HOLD' =
      deltaUsd > 250 ? 'BUY' : deltaUsd < -250 ? 'SELL' : 'HOLD';
    return {
      id: p.id,
      symbol: p.symbol,
      currentUsd: p.notionalUsd,
      targetUsd,
      deltaUsd,
      action,
      currentWeightPct: (p.notionalUsd / markValueUsd) * 100,
      targetWeightPct: (targetUsd / markValueUsd) * 100,
    };
  });

  tickets.sort((a, b) => Math.abs(b.deltaUsd) - Math.abs(a.deltaUsd));

  const lvarSavingsUsd = Math.max(0, baseline.lvarUsd - bestSummary.lvarUsd);
  const haircutSavingsUsd = Math.max(
    0,
    baseline.totalExitHaircutUsd - bestSummary.totalExitHaircutUsd
  );

  return {
    currentLvarUsd: baseline.lvarUsd,
    optimizedLvarUsd: bestSummary.lvarUsd,
    lvarSavingsUsd,
    lvarSavingsPct:
      baseline.lvarUsd > 0 ? (lvarSavingsUsd / baseline.lvarUsd) * 100 : 0,
    currentHaircutUsd: baseline.totalExitHaircutUsd,
    optimizedHaircutUsd: bestSummary.totalExitHaircutUsd,
    haircutSavingsUsd,
    tickets,
  };
}
