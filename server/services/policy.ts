import type { PayoutPolicy } from '../config/payoutPolicy.js';
import type { Quote } from './pricing.js';

/**
 * Policy: may this page be paid right now, with no person involved?
 * Pure function. AUTO only when every rule passes; DENY only when there is
 * nothing to pay for; everything else goes to the review desk with reasons.
 */

export type Decision = 'auto' | 'review' | 'deny';

/** Flags that always need a person's eyes before money moves. */
const REVIEW_FLAGS = ['low_confidence', 'poor_photo', 'possible_duplicate'];

export interface PolicyInput {
  quote: Quote;
  score: number;
  flags: readonly string[];
  /** This wallet's automatic payouts in the last 24 h (paid or in flight), excluding this page. */
  walletToday: { baseUnits: number; pages: number };
  /** All automatic payouts in the last 24 h (paid or in flight), excluding this page. */
  globalTodayBaseUnits: number;
  /** Whether the wallet can receive USDC at all. */
  optedIn: boolean;
  /** A number in [0, 1) used for audit sampling (random in production, fixed in tests). */
  auditRoll: number;
}

export interface PolicyResult {
  decision: Decision;
  reasons: string[];
}

/** Plain-language versions of the reason codes, for the uploader and the reviewer. */
export const REASON_TEXT: Record<string, string> = {
  ineligible: 'this is not a printed page with handwriting on it, so there is nothing to pay for',
  treasury_empty: 'the treasury is empty right now; it will be paid when it is refilled',
  auto_disabled: 'automatic payouts are switched off',
  'flag:low_confidence': 'the measurement was unsure',
  'flag:poor_photo': 'the photo is blurry or dark',
  'flag:possible_duplicate': 'it looks like a page that was sent before',
  score_below_min: 'the score is below the automatic minimum',
  over_auto_max: 'the reward is large enough that a person checks it first',
  wallet_daily_pages: "this wallet reached today's automatic page limit",
  wallet_daily_usdc: "this wallet reached today's automatic USDC limit",
  global_daily: "the treasury reached today's automatic payout limit",
  not_opted_in: 'the wallet has not enabled USDC yet',
  audit_sample: 'picked at random for a quality check',
};

export function decide(input: PolicyInput, p: PayoutPolicy): PolicyResult {
  const { quote } = input;
  if (quote.basis === 'ineligible') return { decision: 'deny', reasons: ['ineligible'] };
  if (quote.basis === 'treasury_empty') return { decision: 'review', reasons: ['treasury_empty'] };

  const reasons: string[] = [];
  if (!p.autoEnabled) reasons.push('auto_disabled');
  for (const f of input.flags) if (REVIEW_FLAGS.includes(f)) reasons.push(`flag:${f}`);
  if (input.score < p.autoMinScore) reasons.push('score_below_min');
  if (quote.amountBaseUnits > p.autoMaxBaseUnits) reasons.push('over_auto_max');
  if (input.walletToday.pages + 1 > p.walletDailyMaxPages) reasons.push('wallet_daily_pages');
  if (input.walletToday.baseUnits + quote.amountBaseUnits > p.walletDailyMaxBaseUnits) reasons.push('wallet_daily_usdc');
  if (input.globalTodayBaseUnits + quote.amountBaseUnits > p.globalDailyMaxBaseUnits) reasons.push('global_daily');
  if (!input.optedIn) reasons.push('not_opted_in');
  if (reasons.length === 0 && input.auditRoll < p.auditSampleRate) reasons.push('audit_sample');

  return reasons.length ? { decision: 'review', reasons } : { decision: 'auto', reasons: [] };
}
