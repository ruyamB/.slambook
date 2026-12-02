import algosdk from 'algosdk';
import { ALGOD_URL, USDC_ASA_ID, getTreasury } from '../config/chain';

/** How long a balance read is reused (uploads in a burst share one read). */
const CACHE_MS = 10_000;
let cache: { at: number; baseUnits: number } | null = null;

/** USDC held by the treasury, in atomic units, read from algod (cached ~10 s). */
export async function readTreasuryBalance(): Promise<number> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.baseUnits;
  const treasury = getTreasury();
  if (!treasury) return 0;
  const algod = new algosdk.Algodv2('', ALGOD_URL, '');
  const info = await algod.accountInformation(treasury.address).do();
  const asset = (info.assets ?? []).find((a) => String(a.assetId) === USDC_ASA_ID);
  const baseUnits = asset ? Number(asset.amount) : 0;
  cache = { at: Date.now(), baseUnits };
  return baseUnits;
}

/** Call after a payout so the next quote sees the new balance. */
export function forgetTreasuryBalance() {
  cache = null;
}
