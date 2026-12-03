import algosdk from 'algosdk';
import { ALGOD_URL, USDC_ASA_ID, getTreasury } from '../config/chain.js';

/** How long a display-only balance read is reused. Quotes never use the cache. */
const CACHE_MS = 10_000;
let cache: { at: number; baseUnits: number } | null = null;

/**
 * USDC held by the treasury, in atomic units, read from algod.
 * `fresh: true` (used for every quote, inside the treasury lock) always reads the
 * chain; otherwise a read up to 10 s old may be reused (review-desk display only).
 */
export async function readTreasuryBalance(opts: { fresh?: boolean } = {}): Promise<number> {
  if (!opts.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.baseUnits;
  const treasury = getTreasury();
  if (!treasury) return 0;
  const algod = new algosdk.Algodv2('', ALGOD_URL, '');
  const info = await algod.accountInformation(treasury.address).do();
  const asset = (info.assets ?? []).find((a) => String(a.assetId) === USDC_ASA_ID);
  const baseUnits = asset ? Number(asset.amount) : 0;
  cache = { at: Date.now(), baseUnits };
  return baseUnits;
}

/** Call after a payout so the next display read sees the new balance. */
export function forgetTreasuryBalance() {
  cache = null;
}
