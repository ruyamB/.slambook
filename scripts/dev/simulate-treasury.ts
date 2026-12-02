/**
 * Simulates the pricing and policy modules (the same code the server runs) against
 * a treasury with no refills, to see how payouts behave as it drains.
 *
 *   npx tsx scripts/dev/simulate-treasury.ts [startUSDC=20] [uploads=500]
 *
 * Every upload is paid immediately in the simulation (it ignores daily limits, so
 * it shows the worst case for how fast the treasury could empty).
 */
import { readPayoutPolicy } from '../../server/config/payoutPolicy';
import { quotePage } from '../../server/services/pricing';
import type { ContributionType } from '../../server/services/reward';

const [startArg, nArg] = process.argv.slice(2);
const p = readPayoutPolicy();
let balance = Math.round(Number(startArg ?? 20) * 1e6);
const uploads = Number(nArg ?? 500);
let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const TYPES: ContributionType[] = ['pages', 'marginalia', 'memory'];

const fmt = (b: number) => (b / 1e6).toFixed(4).padStart(9);
let paid = 0, zero = 0, ineligible = 0, minBalance = balance;
console.log(`start ${fmt(balance)} USDC · float ${fmt(p.floatBaseUnits)} · target ${fmt(p.targetBaseUnits)} · max share ${p.maxSharePerPage}\n`);
console.log('upload   balance   quote   basis');
for (let i = 1; i <= uploads; i++) {
  const noHand = rand() < 0.15;
  const q = quotePage(
    { score: Math.round(rand() * 100), type: TYPES[i % 3], flags: noHand ? ['no_handwriting'] : [] },
    { balanceBaseUnits: balance, reservedBaseUnits: 0 },
    p,
  );
  if (q.basis === 'ineligible') ineligible++;
  else if (q.amountBaseUnits === 0) zero++;
  balance -= q.amountBaseUnits;
  paid += q.amountBaseUnits;
  minBalance = Math.min(minBalance, balance);
  if (balance < 0) throw new Error(`balance went negative at upload ${i}`);
  if (i <= 5 || i % Math.max(1, Math.floor(uploads / 20)) === 0) console.log(`${String(i).padStart(6)} ${fmt(balance)} ${fmt(q.amountBaseUnits)}   ${q.basis}`);
}
console.log(`\npaid out ${fmt(paid)} USDC over ${uploads} uploads · ${ineligible} without handwriting (0) · ${zero} quoted 0 (treasury empty)`);
console.log(`lowest balance ${fmt(minBalance)} USDC (float ${fmt(p.floatBaseUnits)}) · never negative ✓`);
