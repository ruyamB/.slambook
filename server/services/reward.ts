export type ContributionType = 'pages' | 'marginalia' | 'memory';

/** Rarer kinds of annotation earn more per point. */
export const TYPE_MULTIPLIERS: Record<ContributionType, number> = {
  pages: 1.0,
  marginalia: 1.45,
  memory: 1.2,
};

const USDC_DECIMALS = 6;

/** USDC paid per score point before the type multiplier. Default 0.01 → 75/100 = 0.75 USDC. */
export function usdcPerPoint(): number {
  const raw = Number(process.env.REWARD_USDC_PER_POINT ?? '0.01');
  return Number.isFinite(raw) && raw >= 0 ? raw : 0.01;
}

export interface Reward {
  score: number;
  multiplier: number;
  /** Atomic USDC units (6 decimals), as a string for on-chain use. */
  baseUnits: string;
  /** Human-readable USDC amount. */
  usdc: number;
}

/**
 * The one place a score becomes money.
 * reward = score × usdcPerPoint × typeMultiplier, rounded down to whole atomic units.
 */
export function computeReward(score: number, type: ContributionType, perPoint = usdcPerPoint()): Reward {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const multiplier = TYPE_MULTIPLIERS[type] ?? 1;
  // Integer math in atomic units avoids float drift (e.g. 0.75 * 1.45).
  const perPointAtomic = Math.round(perPoint * 10 ** USDC_DECIMALS);
  const multiplierBps = Math.round(multiplier * 10_000);
  const atomic = Math.floor((clamped * perPointAtomic * multiplierBps) / 10_000);
  return {
    score: clamped,
    multiplier,
    baseUnits: String(atomic),
    usdc: atomic / 10 ** USDC_DECIMALS,
  };
}
