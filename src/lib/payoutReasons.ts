/** Plain-language payout policy reasons (mirrors REASON_TEXT in server/services/policy.ts). */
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

export function reasonText(reasons: string[] | null | undefined): string {
  return (reasons ?? []).map((r) => REASON_TEXT[r] ?? r).join('; ');
}
