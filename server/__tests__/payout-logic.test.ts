import { describe, expect, it } from 'vitest';
import { readPayoutPolicy } from '../config/payoutPolicy';
import { availableFunds, quotePage, type TreasuryState } from '../services/pricing';
import { decide, type PolicyInput } from '../services/policy';
import type { ContributionType } from '../services/reward';

const P = readPayoutPolicy({}); // the documented defaults
const usdc = (n: number) => Math.round(n * 1e6);
const T = (balance: number, reserved = 0): TreasuryState => ({ balanceBaseUnits: usdc(balance), reservedBaseUnits: usdc(reserved) });
const page = (score: number, type: ContributionType = 'marginalia', flags: string[] = []) => ({ score, type, flags });

// Small deterministic PRNG so the property checks are reproducible.
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const TYPES: ContributionType[] = ['pages', 'marginalia', 'memory'];

describe('pricing', () => {
  it('matches the worked example: 61 on margin notes with 19.85 USDC in the treasury', () => {
    const q = quotePage(page(61), T(19.85), P);
    expect(q.availableBaseUnits).toBe(usdc(17.85));
    expect(q.amountBaseUnits).toBeGreaterThan(usdc(0.31));
    expect(q.amountBaseUnits).toBeLessThan(usdc(0.33));
  });

  it('never quotes more than the per-page share of what is available', () => {
    const r = rng(1);
    for (let i = 0; i < 5000; i++) {
      const t = T(r() * 500, r() * 50);
      const q = quotePage(page(Math.round(r() * 100), TYPES[i % 3]), t, P);
      expect(q.amountBaseUnits).toBeLessThanOrEqual(Math.floor(availableFunds(t, P) * P.maxSharePerPage));
      expect(Number.isInteger(q.amountBaseUnits)).toBe(true);
    }
  });

  it('pays more as the treasury fills', () => {
    const r = rng(2);
    for (let i = 0; i < 2000; i++) {
      const score = Math.round(r() * 100);
      const low = r() * 200, high = low + r() * 200;
      expect(quotePage(page(score), T(high), P).amountBaseUnits).toBeGreaterThanOrEqual(quotePage(page(score), T(low), P).amountBaseUnits);
    }
  });

  it('gives every page with handwriting at least the floor (or the whole cap) while funds remain', () => {
    const r = rng(3);
    for (let i = 0; i < 3000; i++) {
      const t = T(r() * 100);
      const q = quotePage(page(Math.round(r() * 100), TYPES[i % 3]), t, P);
      if (q.capBaseUnits > 0) expect(q.amountBaseUnits).toBeGreaterThanOrEqual(Math.min(P.floorBaseUnits, q.capBaseUnits));
    }
    expect(quotePage(page(0), T(30), P).amountBaseUnits).toBe(P.floorBaseUnits);
  });

  it('pays nothing for pages without handwriting', () => {
    expect(quotePage(page(80, 'pages', ['no_handwriting']), T(100), P)).toMatchObject({ amountBaseUnits: 0, basis: 'ineligible' });
    expect(quotePage(page(80, 'pages', ['no_handwriting', 'printed_only']), T(100), P).amountBaseUnits).toBe(0);
  });

  it('pays nothing when the treasury is empty, counting the float and reservations', () => {
    expect(quotePage(page(90), T(0), P)).toMatchObject({ amountBaseUnits: 0, basis: 'treasury_empty' });
    expect(quotePage(page(90), T(2), P).basis).toBe('treasury_empty'); // all of it is float
    expect(quotePage(page(90), T(10, 8), P).basis).toBe('treasury_empty'); // the rest is reserved
  });

  it('scales from 0.25× to 2× nominal with treasury health', () => {
    const nominal = 610_000; // 61 on whole pages
    expect(quotePage(page(61, 'pages'), T(2 + 1000), P).amountBaseUnits).toBe(nominal * 2);
    expect(quotePage(page(61, 'pages'), T(2 + 50), P).amountBaseUnits).toBe(nominal);
    expect(quotePage(page(61, 'pages'), T(2 + 8), P).amountBaseUnits).toBe(Math.min(nominal * 0.25, usdc(8) * 0.03));
  });

  it('never quotes dust: below the minimum payable, the treasury counts as empty', () => {
    const r = rng(4);
    for (let i = 0; i < 3000; i++) {
      const q = quotePage(page(Math.round(r() * 100), TYPES[i % 3]), T(2 + r() * 0.2), P);
      expect(q.amountBaseUnits === 0 || q.amountBaseUnits >= P.minPayableBaseUnits).toBe(true);
    }
    expect(quotePage(page(80), T(2.01), P).basis).toBe('treasury_empty'); // cap 0.0003 < 0.001
  });

  it('reservations stop concurrent quotes from overselling', () => {
    // Quote pages one after another, each reserving its amount, as the advisory lock serialises them.
    let reserved = 0;
    const balance = usdc(5);
    for (let i = 0; i < 400; i++) {
      const q = quotePage(page(100, 'marginalia'), { balanceBaseUnits: balance, reservedBaseUnits: reserved }, P);
      reserved += q.amountBaseUnits;
      expect(reserved).toBeLessThanOrEqual(balance - P.floatBaseUnits);
    }
  });
});

describe('policy', () => {
  const quote = (amount: number, basis: 'scaled' | 'ineligible' | 'treasury_empty' = 'scaled') =>
    ({ amountBaseUnits: amount, nominalBaseUnits: amount, availableBaseUnits: usdc(20), capBaseUnits: usdc(1), health: 0.4, basis }) as const;
  const base: PolicyInput = {
    quote: quote(usdc(0.3)), score: 61, flags: [], walletToday: { baseUnits: 0, pages: 0 },
    globalTodayBaseUnits: 0, optedIn: true, auditRoll: 0.99,
  };
  const cases: [string, Partial<PolicyInput>, string, string?][] = [
    ['a clean page within every limit', {}, 'auto'],
    ['no handwriting', { quote: quote(0, 'ineligible') }, 'deny', 'ineligible'],
    ['empty treasury', { quote: quote(0, 'treasury_empty') }, 'review', 'treasury_empty'],
    ['a review flag', { flags: ['poor_photo'] }, 'review', 'flag:poor_photo'],
    ['a possible duplicate', { flags: ['possible_duplicate'] }, 'review', 'flag:possible_duplicate'],
    ['a low score', { score: 12 }, 'review', 'score_below_min'],
    ['a big reward', { quote: quote(usdc(1.5)) }, 'review', 'over_auto_max'],
    ['the sixth page today', { walletToday: { baseUnits: 0, pages: 5 } }, 'review', 'wallet_daily_pages'],
    ['over the wallet budget', { walletToday: { baseUnits: usdc(2.9), pages: 1 } }, 'review', 'wallet_daily_usdc'],
    ['over the global budget', { globalTodayBaseUnits: usdc(9.9) }, 'review', 'global_daily'],
    ['no USDC opt-in', { optedIn: false }, 'review', 'not_opted_in'],
    ['an audit sample', { auditRoll: 0.01 }, 'review', 'audit_sample'],
  ];
  for (const [name, patch, decision, reason] of cases) {
    it(`${name} → ${decision}`, () => {
      const r = decide({ ...base, ...patch }, P);
      expect(r.decision).toBe(decision);
      if (reason) expect(r.reasons).toContain(reason);
    });
  }

  it('the kill switch sends everything to review', () => {
    const off = readPayoutPolicy({ AUTO_PAYOUT_ENABLED: 'false' });
    expect(decide(base, off)).toMatchObject({ decision: 'review', reasons: ['auto_disabled'] });
  });

  it('reads parameters from env and ignores nonsense', () => {
    const p = readPayoutPolicy({ FLOOR_USDC: '0.05', MAX_SHARE_PER_PAGE: '7', AUTO_MIN_SCORE: 'abc' });
    expect(p.floorBaseUnits).toBe(50_000);
    expect(p.maxSharePerPage).toBe(1); // clamped
    expect(p.autoMinScore).toBe(30); // default
  });
});
