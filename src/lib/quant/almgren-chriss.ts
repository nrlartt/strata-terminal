import { getDexSpec } from '@/lib/solana/catalog';

export interface AlmgrenChrissParams {
  totalNotionalUsd: number;
  reserveUsd: number;
  dexId: string;
  poolFeePct: number;
  realizedVolAnnPct: number;
  horizonHours: number;
  slices: number;
  riskAversionLambda?: number; // legacy explicit lambda
  urgency?: number; // 0 (TWAP) .. 10 (aggressive front-load)
}

export interface ExecutionSlicePoint {
  step: number;
  hourOffset: number;
  optimalRemainingUsd: number;
  twapRemainingUsd: number;
  instantRemainingUsd: number;
  optimalSliceUsd: number;
  sliceImpactBps: number;
}

export interface FrontierPoint {
  lambda: number;
  urgency: number;
  expectedCostUsd: number;
  costStdUsd: number;
  frontLoadPct: number;
}

export interface AlmgrenChrissResult {
  optimalExpectedCostUsd: number;
  optimalCostBps: number;
  optimalCostStdUsd: number;
  twapExpectedCostUsd: number;
  twapCostBps: number;
  twapCostStdUsd: number;
  instantDumpCostUsd: number;
  instantDumpCostBps: number;
  savingsVsDumpUsd: number;
  savingsVsDumpBps: number;
  frontLoadPct: number;
  kappa: number;
  impliedLambda: number;
  urgencyUsed: number;
  trajectory: ExecutionSlicePoint[];
  frontier: FrontierPoint[];
}

function evaluateSchedule(
  slicesUsd: number[],
  totalNotionalUsd: number,
  eta: number,
  gamma: number,
  feeRate: number,
  hourlyVar: number,
  tauHours: number
): { expectedCostUsd: number; costStdUsd: number } {
  let remaining = totalNotionalUsd;
  let permCost = 0;
  let tempCost = 0;
  let varSum = 0;
  const fixedFeeCost = totalNotionalUsd * feeRate;

  for (const nK of slicesUsd) {
    permCost += 0.5 * gamma * nK * nK;
    tempCost += eta * nK * nK;
    remaining = Math.max(0, remaining - nK);
    varSum += remaining * remaining * hourlyVar * tauHours;
  }

  return {
    expectedCostUsd: Math.min(totalNotionalUsd * 0.95, fixedFeeCost + permCost + tempCost),
    costStdUsd: Math.sqrt(Math.max(0, varSum)),
  };
}

function computeSlicesForKappa(
  totalNotionalUsd: number,
  slices: number,
  horizonHours: number,
  kappa: number
): { slicesUsd: number[]; remainingTrajectory: number[] } {
  const n = Math.max(2, Math.round(slices));
  const tau = Math.max(0.05, horizonHours / n);
  const safeKappa = Math.max(0, kappa);

  const remainingTrajectory: number[] = [totalNotionalUsd];
  if (safeKappa * horizonHours < 1e-4) {
    for (let k = 1; k <= n; k++) {
      remainingTrajectory.push(totalNotionalUsd * (1 - k / n));
    }
  } else {
    const denom = Math.sinh(Math.min(40, safeKappa * horizonHours));
    for (let k = 1; k <= n; k++) {
      const tRem = Math.max(0, horizonHours - k * tau);
      const rem =
        denom > 0
          ? totalNotionalUsd * (Math.sinh(Math.min(40, safeKappa * tRem)) / denom)
          : 0;
      remainingTrajectory.push(k === n ? 0 : Math.max(0, rem));
    }
  }

  const slicesUsd: number[] = [];
  for (let k = 1; k <= n; k++) {
    slicesUsd.push(Math.max(0, remainingTrajectory[k - 1] - remainingTrajectory[k]));
  }
  return { slicesUsd, remainingTrajectory };
}

export function solveAlmgrenChriss(params: AlmgrenChrissParams): AlmgrenChrissResult {
  const total = Math.max(100, params.totalNotionalUsd);
  const reserve = Math.max(5_000, params.reserveUsd);
  const slices = Math.max(2, Math.min(48, Math.round(params.slices)));
  const horizonHours = Math.max(0.5, Math.min(72, params.horizonHours));
  const tau = horizonHours / slices;

  const spec = getDexSpec(params.dexId);
  const concentration =
    spec.model === 'clmm' || spec.model === 'dlmm' ? spec.concentrationFactor : 1.0;

  const halfReserve = reserve / 2;
  const eta = 1 / (halfReserve * concentration);
  const gamma = 0.25 / halfReserve;

  const hourlyVol = Math.max(
    0.001,
    params.realizedVolAnnPct / 100 / Math.sqrt(24 * 365)
  );
  const hourlyVar = hourlyVol * hourlyVol;
  const feeRate = Math.max(0, params.poolFeePct) / 100;

  let kappa = 0;
  let urgencyUsed = 0;
  let impliedLambda = 0;

  if (params.urgency !== undefined) {
    urgencyUsed = Math.max(0, Math.min(40, params.urgency));
    kappa = (urgencyUsed * 0.65) / horizonHours;
    impliedLambda = (kappa * kappa * eta) / Math.max(1e-18, hourlyVar);
  } else {
    impliedLambda = Math.max(0, params.riskAversionLambda ?? 0);
    kappa = Math.sqrt(Math.max(0, (impliedLambda * hourlyVar) / Math.max(1e-18, eta)));
    urgencyUsed = (kappa * horizonHours) / 0.65;
  }

  const opt = computeSlicesForKappa(total, slices, horizonHours, kappa);
  const optEval = evaluateSchedule(
    opt.slicesUsd,
    total,
    eta,
    gamma,
    feeRate,
    hourlyVar,
    tau
  );

  const twapSlices = new Array<number>(slices).fill(total / slices);
  const twapEval = evaluateSchedule(
    twapSlices,
    total,
    eta,
    gamma,
    feeRate,
    hourlyVar,
    tau
  );

  const instantDumpSlices = [total];
  const dumpEval = evaluateSchedule(
    instantDumpSlices,
    total,
    eta,
    gamma,
    feeRate,
    hourlyVar,
    tau
  );

  const trajectory: ExecutionSlicePoint[] = [];
  for (let k = 0; k <= slices; k++) {
    const sliceUsd = k === 0 ? 0 : opt.slicesUsd[k - 1];
    const sliceImpactBps =
      sliceUsd > 0 ? (sliceUsd / (halfReserve * concentration + sliceUsd)) * 10_000 : 0;
    trajectory.push({
      step: k,
      hourOffset: Number((k * tau).toFixed(2)),
      optimalRemainingUsd: opt.remainingTrajectory[k],
      twapRemainingUsd: total * (1 - k / slices),
      instantRemainingUsd: k === 0 ? total : 0,
      optimalSliceUsd: sliceUsd,
      sliceImpactBps,
    });
  }

  const urgencySweep = [
    0, 0.4, 0.8, 1.2, 1.7, 2.2, 2.8, 3.5, 4.3, 5.2, 6.2, 7.5, 9.0, 11.0, 14.0, 18.0,
    24.0, 35.0,
  ];
  const frontier: FrontierPoint[] = urgencySweep.map((urg) => {
    const kVal = (urg * 0.65) / horizonHours;
    const lam = (kVal * kVal * eta) / Math.max(1e-18, hourlyVar);
    const res = computeSlicesForKappa(total, slices, horizonHours, kVal);
    const ev = evaluateSchedule(
      res.slicesUsd,
      total,
      eta,
      gamma,
      feeRate,
      hourlyVar,
      tau
    );
    return {
      lambda: lam,
      urgency: urg,
      expectedCostUsd: ev.expectedCostUsd,
      costStdUsd: ev.costStdUsd,
      frontLoadPct: total > 0 ? (res.slicesUsd[0] / total) * 100 : 0,
    };
  });

  const savingsVsDumpUsd = Math.max(0, dumpEval.expectedCostUsd - optEval.expectedCostUsd);

  return {
    optimalExpectedCostUsd: optEval.expectedCostUsd,
    optimalCostBps: (optEval.expectedCostUsd / total) * 10_000,
    optimalCostStdUsd: optEval.costStdUsd,
    twapExpectedCostUsd: twapEval.expectedCostUsd,
    twapCostBps: (twapEval.expectedCostUsd / total) * 10_000,
    twapCostStdUsd: twapEval.costStdUsd,
    instantDumpCostUsd: dumpEval.expectedCostUsd,
    instantDumpCostBps: (dumpEval.expectedCostUsd / total) * 10_000,
    savingsVsDumpUsd,
    savingsVsDumpBps: (savingsVsDumpUsd / total) * 10_000,
    frontLoadPct: total > 0 ? (opt.slicesUsd[0] / total) * 100 : 0,
    kappa,
    impliedLambda,
    urgencyUsed,
    trajectory,
    frontier,
  };
}

export interface CandidateDexPool {
  address: string;
  dexId: string;
  dexName: string;
  pairLabel: string;
  reserveUsd: number;
  poolFeePct: number;
  volume24hUsd?: number;
}

export interface PoolSplitAllocation {
  address: string;
  dexName: string;
  pairLabel: string;
  reserveUsd: number;
  weightPct: number;
  allocatedUsd: number;
  poolImpactBps: number;
}

export interface MultiPoolSplitResult {
  totalOrderUsd: number;
  poolCount: number;
  singleBestDex: string;
  singleBestCostUsd: number;
  singleBestCostBps: number;
  multiPoolCostUsd: number;
  multiPoolCostBps: number;
  savingsUsd: number;
  savingsBps: number;
  allocations: PoolSplitAllocation[];
}

function isSpoofedOrDustPool(pool: CandidateDexPool): boolean {
  if (!Number.isFinite(pool.reserveUsd) || pool.reserveUsd < 10_000) return true;
  if (pool.reserveUsd > 100_000_000 && (pool.volume24hUsd ?? 0) < 10_000_000) {
    return true;
  }
  return false;
}

export function solveMultiPoolOptimalSplit(
  totalOrderUsd: number,
  candidatePools: CandidateDexPool[]
): MultiPoolSplitResult {
  const order = Math.max(100, totalOrderUsd);
  const seen = new Set<string>();
  const filtered: CandidateDexPool[] = [];

  for (const p of candidatePools) {
    if (!p.address || seen.has(p.address) || isSpoofedOrDustPool(p)) continue;
    seen.add(p.address);
    filtered.push(p);
  }

  filtered.sort((a, b) => b.reserveUsd - a.reserveUsd);
  const selected = filtered.slice(0, 4);

  if (selected.length === 0) {
    return {
      totalOrderUsd: order,
      poolCount: 0,
      singleBestDex: 'Solana DEX',
      singleBestCostUsd: 0,
      singleBestCostBps: 0,
      multiPoolCostUsd: 0,
      multiPoolCostBps: 0,
      savingsUsd: 0,
      savingsBps: 0,
      allocations: [],
    };
  }

  const metrics = selected.map((pool) => {
    const spec = getDexSpec(pool.dexId);
    const concentration =
      spec.model === 'clmm' || spec.model === 'dlmm' ? spec.concentrationFactor : 1.0;
    const halfReserve = Math.max(2_500, pool.reserveUsd / 2);
    const eta = 1 / (halfReserve * concentration);
    const feeRate = Math.max(0, pool.poolFeePct) / 100;
    const singleCostUsd = Math.min(order * 0.95, order * feeRate + eta * order * order);
    return { pool, eta, feeRate, invEta: 1 / eta, singleCostUsd };
  });

  let bestSingle = metrics[0];
  for (const m of metrics) {
    if (m.singleCostUsd < bestSingle.singleCostUsd) {
      bestSingle = m;
    }
  }

  const sumInvEta = metrics.reduce((acc, m) => acc + m.invEta, 0);
  let splitCostRaw = 0;
  let allocations: PoolSplitAllocation[] = metrics.map((m) => {
    const w = sumInvEta > 0 ? m.invEta / sumInvEta : 1 / metrics.length;
    const allocatedUsd = order * w;
    const feeCost = allocatedUsd * m.feeRate;
    const impactCost = m.eta * allocatedUsd * allocatedUsd;
    splitCostRaw += feeCost + impactCost;
    const impactBps = order > 0 && allocatedUsd > 0
      ? ((feeCost + impactCost) / allocatedUsd) * 10_000
      : 0;
    return {
      address: m.pool.address,
      dexName: m.pool.dexName,
      pairLabel: m.pool.pairLabel,
      reserveUsd: m.pool.reserveUsd,
      weightPct: w * 100,
      allocatedUsd,
      poolImpactBps: impactBps,
    };
  });

  let multiPoolCostUsd = Math.min(order * 0.95, splitCostRaw);
  // Guard against fee differences making split slightly worse than single-best venue
  if (multiPoolCostUsd > bestSingle.singleCostUsd) {
    multiPoolCostUsd = bestSingle.singleCostUsd;
    allocations = metrics.map((m) => {
      const isWinner = m.pool.address === bestSingle.pool.address;
      return {
        address: m.pool.address,
        dexName: m.pool.dexName,
        pairLabel: m.pool.pairLabel,
        reserveUsd: m.pool.reserveUsd,
        weightPct: isWinner ? 100 : 0,
        allocatedUsd: isWinner ? order : 0,
        poolImpactBps: isWinner ? (bestSingle.singleCostUsd / order) * 10_000 : 0,
      };
    });
  }

  const savingsUsd = Math.max(0, bestSingle.singleCostUsd - multiPoolCostUsd);

  return {
    totalOrderUsd: order,
    poolCount: selected.length,
    singleBestDex: bestSingle.pool.dexName,
    singleBestCostUsd: bestSingle.singleCostUsd,
    singleBestCostBps: (bestSingle.singleCostUsd / order) * 10_000,
    multiPoolCostUsd,
    multiPoolCostBps: (multiPoolCostUsd / order) * 10_000,
    savingsUsd,
    savingsBps: (savingsUsd / order) * 10_000,
    allocations: allocations.filter((a) => a.weightPct > 0.05),
  };
}
