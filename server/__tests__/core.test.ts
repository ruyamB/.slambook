import { describe, expect, it, beforeAll } from 'vitest';
import { computeReward } from '../services/reward';
import { computeOverall, phashDistance, TYPE_WEIGHTS } from '../services/rubric';
import { contributionIdFromPath } from '../x402/rewardResource';

describe('computeReward', () => {
  it('pays score/100 USDC times the type multiplier', () => {
    expect(computeReward(75, 'pages', 0.01)).toMatchObject({ baseUnits: '750000', usdc: 0.75 });
    expect(computeReward(75, 'marginalia', 0.01)).toMatchObject({ baseUnits: '1087500', usdc: 1.0875 });
    expect(computeReward(75, 'memory', 0.01)).toMatchObject({ baseUnits: '900000', usdc: 0.9 });
  });
  it('clamps scores to 0..100 and pays nothing for 0', () => {
    expect(computeReward(140, 'pages', 0.01).baseUnits).toBe('1000000');
    expect(computeReward(-5, 'pages', 0.01).baseUnits).toBe('0');
  });
  it('avoids float drift', () => {
    expect(computeReward(33, 'marginalia', 0.01).baseUnits).toBe('478500');
  });
});

describe('computeOverall', () => {
  const all = (n: number) => Object.fromEntries(
    ['dialogue', 'insight', 'presence', 'specificity', 'temporalDepth', 'visualCharacter', 'effort', 'legibility'].map((d) => [d, { score: n }]),
  );
  it('weights sum to 1 for every type', () => {
    for (const w of Object.values(TYPE_WEIGHTS)) {
      expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    }
  });
  it('maps all-10 to 100 and all-0 to 0', () => {
    expect(computeOverall(all(10), 'marginalia').overall).toBe(100);
    expect(computeOverall(all(0), 'memory').overall).toBe(0);
  });
  it('lets illegible pages lose at most 15%', () => {
    expect(computeOverall({ ...all(10), legibility: { score: 0 } }, 'pages').overall).toBe(85);
  });
  it('values the same marks differently per type', () => {
    const marginNote = { ...all(2), dialogue: { score: 10 }, insight: { score: 10 }, legibility: { score: 10 } };
    expect(computeOverall(marginNote, 'marginalia').overall).toBeGreaterThan(computeOverall(marginNote, 'memory').overall);
  });
  it('re-normalises over rated dimensions and reports missing ones', () => {
    const r = computeOverall({ dialogue: { score: 8 }, insight: { score: null } }, 'marginalia');
    expect(r.overall).toBe(80);
    expect(r.missing).toContain('insight');
  });
});

describe('phashDistance', () => {
  it('counts differing bits', () => {
    expect(phashDistance('ffffffffffffffff', 'ffffffffffffffff')).toBe(0);
    expect(phashDistance('ffffffffffffffff', 'fffffffffffffff0')).toBe(4);
    expect(phashDistance('ff', 'ffff')).toBe(Infinity);
  });
});

describe('contributionIdFromPath', () => {
  it('extracts the id only from the reward route', () => {
    expect(contributionIdFromPath('/api/x402/rewards/SB-ABC-12EF')).toBe('SB-ABC-12EF');
    expect(contributionIdFromPath('/api/x402/rewards/../admin')).toBeNull();
    expect(contributionIdFromPath('/api/other/SB-1')).toBeNull();
  });
});

describe('scorer callback signature', () => {
  let mod: typeof import('../services/scorer');
  beforeAll(async () => {
    process.env.SCORER_SECRET = 'test-secret';
    process.env.DATABASE_URL ||= 'postgres://unused/unused';
    mod = await import('../services/scorer');
  });
  it('accepts the right HMAC and rejects anything else', () => {
    const body = Buffer.from('{"contributionId":"SB-1"}');
    expect(mod.verifySignature(body, mod.signBody(body))).toBe(true);
    expect(mod.verifySignature(body, mod.signBody(Buffer.from('tampered')))).toBe(false);
    expect(mod.verifySignature(body, undefined)).toBe(false);
  });
});
