import { describe, expect, it } from 'vitest';
import { computeReward } from '../services/reward';
import { applyMeaning, computeOverall, phashDistance, TYPE_WEIGHTS } from '../services/rubric';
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
    ['handwriting', 'effort', 'margins', 'visualCharacter', 'temporalDepth', 'photoQuality'].map((d) => [d, { score: n }]),
  );
  it('weights sum to 1 for every type, with effort capped at 30%', () => {
    for (const w of Object.values(TYPE_WEIGHTS)) {
      expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
      expect(w.effort).toBeLessThanOrEqual(0.3);
    }
  });
  it('maps all-10 to 100 and all-0 to 0', () => {
    expect(computeOverall(all(10), 'marginalia').overall).toBe(100);
    expect(computeOverall(all(0), 'memory').overall).toBe(0);
  });
  it('lets a poor photo lose at most 15%', () => {
    expect(computeOverall({ ...all(10), photoQuality: { score: 0 } }, 'pages').overall).toBe(85);
  });
  it('values the same marks differently per type', () => {
    const marginNotes = { ...all(2), margins: { score: 10 }, handwriting: { score: 9 }, photoQuality: { score: 10 } };
    expect(computeOverall(marginNotes, 'marginalia').overall).toBeGreaterThan(computeOverall(marginNotes, 'memory').overall);
  });
  it('re-normalises over measured marks and reports missing ones', () => {
    const r = computeOverall({ handwriting: { score: 8 }, margins: { score: null } }, 'marginalia');
    expect(r.overall).toBe(80);
    expect(r.missing).toContain('margins');
  });
});

describe('applyMeaning', () => {
  it('adds the reviewer meaning adjustment within ±20 and clamps to 0..100', () => {
    expect(applyMeaning(60, 12)).toBe(72);
    expect(applyMeaning(60, -50)).toBe(40);
    expect(applyMeaning(95, 20)).toBe(100);
    expect(applyMeaning(5, -20)).toBe(0);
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
