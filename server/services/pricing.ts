import type { PayoutPolicy } from '../config/payoutPolicy.js';
import { computeReward, type ContributionType } from './reward.js';

/**
 * Pricing: what the treasury can afford to pay for a page. Pure functions, all
 * amounts in USDC atomic units.
 *
 *   available = balance − reserved − float
 *   health    = clamp(available / target, healthMin, healthMax)
 *   quote     = min(nominal × health, available × maxSharePerPage)
 *   real handwriting: quote ≥ min(floor, available × maxSharePerPage)
 *   no handwriting / printed only: quote = 0
 *   below minPayable: the treasury counts as empty (no dust transfers)
 *
 * Because one page can take only a small share of what is left, quotes shrink
 * smoothly as the treasury empties, and never promise more than it holds.
 */

export interface TreasuryState {
  /** USDC the treasury holds on-chain. */
  balanceBaseUnits: number;
  /** USDC already promised to other pages (open quotes, approved, paying). */
  reservedBaseUnits: number;
}

/** Flags meaning there is nothing to pay for: no human marks on the page. */
export const INELIGIBLE_FLAGS = ['no_handwriting', 'printed_only', 'not_a_page'] as const;

export interface Quote {
  amountBaseUnits: number;
  nominalBaseUnits: number;
  availableBaseUnits: number;
  capBaseUnits: number;
  health: number;
  /** Why the amount is what it is, for the reviewer and the user. */
  basis: 'scaled' | 'capped' | 'floor' | 'ineligible' | 'treasury_empty';
}

export function availableFunds(t: TreasuryState, p: PayoutPolicy): number {
  return Math.max(0, Math.floor(t.balanceBaseUnits - t.reservedBaseUnits - p.floatBaseUnits));
}

export function treasuryHealth(available: number, p: PayoutPolicy): number {
  return Math.min(p.healthMax, Math.max(p.healthMin, available / p.targetBaseUnits));
}

export function quotePage(
  page: { score: number; type: ContributionType; flags: readonly string[] },
  t: TreasuryState,
  p: PayoutPolicy,
): Quote {
  const nominal = Number(computeReward(page.score, page.type, p.usdcPerPoint).baseUnits);
  const available = availableFunds(t, p);
  const health = treasuryHealth(available, p);
  const cap = Math.floor(available * p.maxSharePerPage);
  const base = { nominalBaseUnits: nominal, availableBaseUnits: available, capBaseUnits: cap, health };

  if (page.flags.some((f) => (INELIGIBLE_FLAGS as readonly string[]).includes(f))) return { ...base, amountBaseUnits: 0, basis: 'ineligible' };
  if (available <= 0 || cap < p.minPayableBaseUnits) return { ...base, amountBaseUnits: 0, basis: 'treasury_empty' };

  const scaled = Math.floor(nominal * health);
  if (scaled > cap) return { ...base, amountBaseUnits: cap, basis: 'capped' };
  const floor = Math.min(p.floorBaseUnits, cap);
  if (scaled < floor) return { ...base, amountBaseUnits: floor, basis: 'floor' };
  return { ...base, amountBaseUnits: scaled, basis: 'scaled' };
}
